//! Joins the pictures of a window while the user scrolls it.

use std::{ops::Range, sync::Arc, time::Duration};

use super::{
    canvas::Canvas,
    crop::{find_columns, is_behind_end},
    frame::{Frame, Levels, MARK, PIXEL, Picture},
    patch::Patch,
    shift::{Kind, Shift, find_position, find_shift, get_band_rows},
};

/// Largest side of the long picture in pixels. Matches `EXPORT_LIMITS` of the editor.
const MAX_SIDE: usize = 65_535;

/// Largest area of the long picture in pixels. Matches `EXPORT_LIMITS` of the editor.
const MAX_AREA: usize = 1 << 27;

/// Time without a new picture after which the window counts as not moving.
const PAUSE: Duration = Duration::from_millis(150);

/// Smallest height of a window in pixels.
pub const MIN_HEIGHT: usize = MARK * 8;

/// Number of the marks of a strip after which its statistics are used.
const MIN_MARKS: usize = 60;

/// State of the long picture.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Progress {
    /// The last picture has its place.
    Following,
    /// The last picture has no common part with the known rows.
    Lost,
    /// The long picture has reached the largest size.
    Full,
}

/// Picture and its position. The first picture has the position zero.
#[derive(Clone)]
struct Placed {
    frame: Arc<Frame>,
    position: i32,
}

/// Numbers of the marks of a strip during all movements.
#[derive(Clone, Copy, Default)]
pub struct Motion {
    /// Marks that have moved together with the contents.
    pub moved: usize,
    /// Marks that have stayed in their place.
    pub still: usize,
    /// Marks that have changed in another way.
    pub other: usize,
}

/// Builds the long picture from the pictures of a window.
pub struct Stitcher {
    levels: Levels,
    canvas: Canvas,
    first: Arc<Frame>,
    last: Placed,
    /// Time of the last picture.
    time: Duration,
    /// Position of the last picture whose rows were written.
    written: i32,
    /// Pictures with the smallest and the largest positions.
    ends: (Placed, Placed),
    /// Pictures with the smallest and the largest positions in which the window did not move.
    settled_ends: Option<(Placed, Placed)>,
    motions: Vec<Motion>,
    progress: Progress,
    /// Part of the window header that replaces the same part of the long picture.
    patch: Option<Patch>,
}

/// Replaces the ends of a range with a picture that is outside of it.
fn extend((first, last): &mut (Placed, Placed), placed: &Placed) {
    if placed.position < first.position {
        *first = placed.clone();
    }
    if placed.position > last.position {
        *last = placed.clone();
    }
}

impl Stitcher {
    /// Starts with the first picture of the window, or returns nothing if it is lower than [`MIN_HEIGHT`].
    pub fn new(picture: Picture, time: Duration) -> Option<Self> {
        if picture.height < MIN_HEIGHT {
            return None;
        }
        let levels = Levels::new(&picture);
        let (width, height, strips) = (picture.width, picture.height, picture.strips());
        let first = Arc::new(Frame::new(picture, &levels));
        let last = Placed {
            frame: first.clone(),
            position: 0,
        };
        let mut canvas = Canvas::new(width, height);
        canvas.write(&first, 0);
        Some(Self {
            levels,
            canvas,
            first,
            time,
            written: 0,
            ends: (last.clone(), last.clone()),
            settled_ends: None,
            last,
            motions: vec![Motion::default(); strips],
            progress: Progress::Following,
            patch: None,
        })
    }

    /// Uses another picture of the same window for the corner in which the system draws its mark.
    ///
    /// - compares the corner of the picture with the corner of the first picture
    /// - remembers the smallest part that contains all differences
    pub fn restore_corner(&mut self, original: &Picture, (width, height): (usize, usize)) {
        self.patch = Patch::new(&self.first.picture, original, (width, height));
    }

    /// Returns the strips that take part in the comparison.
    ///
    /// - excludes the strips that stay in their place or move differently from the contents
    /// - includes the strips about which too little is known
    fn get_strips(&self) -> Vec<usize> {
        let is_used = |motion: &Motion| {
            let Motion {
                moved,
                still,
                other,
            } = *motion;
            moved + still + other < MIN_MARKS || moved * 4 >= still && moved * 2 >= other
        };
        (0..self.motions.len())
            .filter(|strip| is_used(&self.motions[*strip]))
            .collect()
    }

    /// Returns the size of the long picture.
    fn get_size(&self) -> (usize, usize) {
        let picture = &self.first.picture;
        let distance = self.ends.0.position.abs_diff(self.ends.1.position) as usize;
        (picture.width, picture.height + distance)
    }

    /// Counts how the marks of each strip have moved. Skips the rows near the edges of the window.
    fn count_motion(&mut self, current: &Frame, shift: i32) {
        let previous = &self.last.frame;
        let height = current.picture.height as i32;
        let edge = height / 10;
        let rows = edge.max(edge - shift)..(height - edge).min(height - edge - shift);
        for (strip, motion) in self.motions.iter_mut().enumerate() {
            for y in rows.clone() {
                let (y, other) = (y as usize, (y + shift) as usize);
                if y + MARK > current.picture.height || other + MARK > current.picture.height {
                    break;
                }
                if current.is_flat(strip, y) {
                    continue;
                }
                let is_moved = current.mark(strip, y) == previous.mark(strip, other)
                    || current.is_near(y, previous, other, strip, MARK);
                let is_still = current.mark(strip, y) == previous.mark(strip, y)
                    || current.is_near(y, previous, y, strip, MARK);
                match (is_moved, is_still) {
                    (true, true) => {}
                    (true, false) => motion.moved += 1,
                    (false, true) => motion.still += 1,
                    (false, false) => motion.other += 1,
                }
            }
        }
    }

    /// Writes the rows of the last picture to the canvas.
    fn write_last(&mut self) {
        self.canvas.write(&self.last.frame, self.last.position);
        self.written = self.last.position;
    }

    /// Remembers that the window did not move in the last picture.
    fn settle(&mut self) {
        if self.progress == Progress::Lost {
            return;
        }
        match &mut self.settled_ends {
            Some(ends) => extend(ends, &self.last),
            None => self.settled_ends = Some((self.last.clone(), self.last.clone())),
        }
    }

    /// Adds a picture with a known position.
    ///
    /// - writes the previous picture if the distance to the rows that were written becomes too large
    /// - writes the picture if the distance is large enough
    fn place(&mut self, frame: Arc<Frame>, position: i32) {
        let margin = self.canvas.margin() as i32;
        if (position - self.written).abs() > margin * 2 && self.last.position != self.written {
            self.write_last();
        }
        self.last = Placed { frame, position };
        extend(&mut self.ends, &self.last);
        if (position - self.written).abs() >= margin {
            self.write_last();
        }
    }

    /// Adds the next picture of the window.
    ///
    /// - finds its distance from the previous picture
    /// - without a reliable distance — finds its position among the known rows
    /// - does not add a picture without a reliable position
    /// - does nothing after the largest size is reached
    pub fn push(&mut self, picture: Picture, time: Duration) -> Progress {
        if self.progress == Progress::Full {
            return self.progress;
        }
        if time.saturating_sub(self.time) >= PAUSE {
            self.settle();
        }
        self.time = time;
        let frame = Arc::new(Frame::new(picture, &self.levels));
        let bands = get_band_rows(&frame);
        let strips = self.get_strips();
        let kind = if self.progress == Progress::Lost {
            Kind::Lost
        } else if self.ends.0.position == self.ends.1.position {
            Kind::First
        } else {
            Kind::Near
        };
        match find_shift(&self.last.frame, &frame, &strips, &bands, kind) {
            Shift::Same | Shift::Changed => self.progress = Progress::Following,
            Shift::Moved(shift) => {
                self.count_motion(&frame, shift);
                self.place(frame, self.last.position + shift);
                self.progress = Progress::Following;
            }
            Shift::Unknown => {
                if self.last.position != self.written {
                    self.write_last();
                }
                let position = find_position(
                    &self.canvas,
                    &self.last.frame,
                    &frame,
                    &strips,
                    &bands,
                    &self.levels,
                );
                self.progress = if let Some(position) = position {
                    self.place(frame, position);
                    Progress::Following
                } else {
                    Progress::Lost
                };
            }
        }
        let (width, height) = self.get_size();
        let step = self.first.picture.height;
        if height + step > MAX_SIDE || (height + step) * width > MAX_AREA {
            self.progress = Progress::Full;
        }
        self.progress
    }

    /// Selects the pictures at the ends of the long picture.
    ///
    /// - uses the pictures in which the window did not move, if it bounced at the end of the contents
    /// - otherwise uses the pictures with the smallest and the largest positions
    fn select_ends(&self) -> (Placed, Placed) {
        let (first, last) = &self.ends;
        let Some((settled_first, settled_last)) = &self.settled_ends else {
            return self.ends.clone();
        };
        let columns = find_columns(&first.frame.picture, &last.frame.picture, &self.motions);
        let limit = self.first.picture.height / 3;
        let is_bounce = |end: &Placed, settled: &Placed, is_top: bool| {
            let distance = end.position.abs_diff(settled.position) as usize;
            distance > 0
                && distance < limit
                && is_behind_end(
                    &end.frame.picture,
                    &settled.frame.picture,
                    &columns,
                    distance,
                    is_top,
                )
        };
        let select = |end: &Placed, settled: &Placed, is_top: bool| {
            [&self.last, settled]
                .into_iter()
                .filter(|settled| is_bounce(end, settled, is_top))
                .max_by_key(|settled| end.position.abs_diff(settled.position))
                .unwrap_or(end)
                .clone()
        };
        let selected = (
            select(first, settled_first, true),
            select(last, settled_last, false),
        );
        if selected.0.position <= selected.1.position {
            selected
        } else {
            self.ends.clone()
        }
    }

    /// Finishes the long picture.
    ///
    /// - selects the pictures at its ends and writes their rows
    /// - keeps only the columns that were scrolled
    /// - keeps the whole window if it was not scrolled
    pub fn finish(mut self) -> LongPicture {
        self.settle();
        let (first, last) = self.select_ends();
        self.canvas.write(&first.frame, first.position);
        self.canvas.write(&last.frame, last.position);
        let source = &self.first.picture;
        let columns = if first.position == last.position {
            0..source.width
        } else {
            find_columns(&first.frame.picture, &last.frame.picture, &self.motions)
        };
        let mut top = first.frame.picture.clone();
        if let Some(patch) = &self.patch {
            patch.apply(&mut top);
        }
        LongPicture {
            width: columns.len(),
            height: source.height + (last.position - first.position) as usize,
            columns,
            start: first.position,
            is_scrolled: first.position != last.position,
            top,
            bottom: last.frame,
            canvas: self.canvas,
        }
    }
}

/// Finished long picture. Its rows are read one by one.
pub struct LongPicture {
    pub width: usize,
    pub height: usize,
    /// Whether the picture is longer than the window.
    pub is_scrolled: bool,
    columns: Range<usize>,
    /// Position of the first row on the canvas.
    start: i32,
    top: Picture,
    bottom: Arc<Frame>,
    canvas: Canvas,
}

impl LongPicture {
    /// Returns the premultiplied BGRA pixels of a row.
    ///
    /// - takes the edges of the window from the pictures at the ends
    /// - takes the other rows from the canvas
    pub fn row(&self, y: usize) -> &[u8] {
        let margin = self.canvas.margin();
        let from_end = self.height - y;
        let window = self.top.height;
        if y >= margin
            && from_end > margin
            && let Some(row) = self.canvas.row(self.start + y as i32)
        {
            return &row[self.columns.start * PIXEL..self.columns.end * PIXEL];
        }
        if y < window && y < from_end {
            self.top.row(y, self.columns.clone())
        } else {
            let y = window.saturating_sub(from_end);
            self.bottom.picture.row(y, self.columns.clone())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIDTH: usize = 480;
    const HEIGHT: usize = 400;
    const SIDEBAR: usize = 128;
    const HEADER: usize = 40;
    const FOOTER: usize = 32;
    const CONTENT: i32 = 3000;

    /// Returns a pseudorandom number that depends only on the arguments.
    fn random(x: usize, y: usize, seed: u64) -> u64 {
        super::super::frame::mix(super::super::frame::mix(seed, x as u64), y as u64) >> 40
    }

    /// Returns the brightness of a pixel of lines of text.
    fn draw_text(x: usize, y: usize, seed: u64) -> u8 {
        let is_letter = y % 20 < 12 && x % 160 < 100 + (y / 20 % 5) * 12;
        if is_letter && random(x / 3, y / 2, seed).is_multiple_of(3) {
            20
        } else {
            240
        }
    }

    /// Draws a window with a header, a footer and a sidebar around the scrolled contents.
    fn draw(position: i32, noise: u64) -> Picture {
        let mut pixels = Vec::with_capacity(WIDTH * HEIGHT * PIXEL);
        for y in 0..HEIGHT {
            for x in 0..WIDTH {
                let row = position + y as i32 - HEADER as i32;
                let value = if y < HEADER {
                    draw_text(x, y, 1) / 2
                } else if x == SIDEBAR - 1 || y >= HEIGHT - FOOTER {
                    100
                } else if x < SIDEBAR {
                    draw_text(x, y, 2) - 10
                } else if (0..CONTENT).contains(&row) {
                    draw_text(x - SIDEBAR, row as usize, 3)
                } else {
                    240
                };
                let shade = value - (noise * random(x, y, noise) % 4) as u8;
                pixels.extend([shade, shade, shade, 255]);
            }
        }
        Picture {
            width: WIDTH,
            height: HEIGHT,
            pixels,
        }
    }

    /// Passes the positions of the window to a new long picture, one every 30 milliseconds.
    fn scroll(
        positions: impl IntoIterator<Item = i32>,
        has_noise: bool,
    ) -> (Progress, LongPicture) {
        let mut positions = positions.into_iter().enumerate();
        let draw =
            |index: usize, position| draw(position, if has_noise { index as u64 + 1 } else { 0 });
        let (index, position) = positions.next().unwrap();
        let mut stitcher = Stitcher::new(draw(index, position), Duration::ZERO).unwrap();
        let mut progress = Progress::Following;
        for (index, position) in positions {
            let time = Duration::from_millis(index as u64 * 30);
            progress = stitcher.push(draw(index, position), time);
        }
        (progress, stitcher.finish())
    }

    /// Checks that the picture has the header, each row of the contents once and the footer.
    fn assert_rows(picture: &LongPicture, first: i32, last: i32) {
        assert_eq!(picture.width, WIDTH - SIDEBAR);
        assert_eq!(picture.height, HEIGHT + (last - first) as usize);
        let (top, bottom) = (draw(first, 0), draw(last, 0));
        for y in 0..picture.height {
            let row = picture.row(y);
            let from_end = picture.height - y;
            if y < HEADER {
                assert_eq!(row, top.row(y, SIDEBAR..WIDTH), "header {y}");
            } else if from_end <= FOOTER {
                assert_eq!(
                    row,
                    bottom.row(HEIGHT - from_end, SIDEBAR..WIDTH),
                    "footer {y}"
                );
            } else {
                let content = (first as usize) + y - HEADER;
                let is_equal = row
                    .chunks_exact(PIXEL)
                    .enumerate()
                    .all(|(x, pixel)| pixel[0] == draw_text(x, content, 3));
                assert!(is_equal, "row {y}");
            }
        }
    }

    #[test]
    fn joins_the_contents_scrolled_down() {
        let (progress, picture) = scroll((0..60).map(|step| step * 37), false);
        assert_eq!(progress, Progress::Following);
        assert_rows(&picture, 0, 59 * 37);
    }

    #[test]
    fn joins_the_contents_scrolled_up_and_back() {
        let up = (0..50).map(|step| 2000 - step * 31);
        let back = (0..10).map(|step| 481 + step * 23);
        let (_, picture) = scroll(up.chain(back), false);
        assert_rows(&picture, 2000 - 49 * 31, 2000);
    }

    #[test]
    fn ignores_the_noise_of_colors() {
        let (progress, picture) = scroll((0..40).map(|step| step * 29), true);
        assert_eq!(progress, Progress::Following);
        assert_eq!(picture.height, HEIGHT + 39 * 29);
    }

    #[test]
    fn stops_at_the_last_known_place() {
        let (progress, picture) = scroll([0, 60, 120, 1500, 1560, 1620], false);
        assert_eq!(progress, Progress::Lost);
        assert_rows(&picture, 0, 120);
    }

    #[test]
    fn continues_after_the_return_to_a_known_place() {
        let (progress, picture) = scroll([0, 60, 120, 180, 1500, 200, 260, 320], false);
        assert_eq!(progress, Progress::Following);
        assert_rows(&picture, 0, 320);
    }

    #[test]
    fn continues_after_the_return_to_the_last_place_with_a_small_change() {
        let mut changed = draw(120, 0);
        for y in 200..212 {
            let start = (y * WIDTH + SIDEBAR + 40) * PIXEL;
            changed.pixels[start..start + 3 * PIXEL].fill(0);
        }
        let mut stitcher = Stitcher::new(draw(0, 0), Duration::ZERO).unwrap();
        let pictures = [draw(60, 0), draw(120, 0), draw(1500, 0), changed];
        let states: Vec<Progress> = pictures
            .into_iter()
            .enumerate()
            .map(|(index, picture)| {
                stitcher.push(picture, Duration::from_millis(index as u64 * 30 + 30))
            })
            .collect();
        assert_eq!(states[2..], [Progress::Lost, Progress::Following]);
    }

    #[test]
    fn removes_the_bounce_at_the_end() {
        let end = CONTENT - (HEIGHT - HEADER - FOOTER) as i32;
        let steps = [-200, -140, -80, -20, 30, 50, 40, 20, 5, 0];
        let (_, picture) = scroll(steps.map(|step| end + step), false);
        assert_rows(&picture, end - 200, end);
    }

    #[test]
    fn restores_the_corner_of_the_window() {
        let mark = |mut picture: Picture| {
            for y in 10..20 {
                let start = (y * WIDTH + SIDEBAR + 8) * PIXEL;
                picture.pixels[start..start + 40 * PIXEL].fill(0);
            }
            picture
        };
        let mut stitcher = Stitcher::new(mark(draw(0, 0)), Duration::ZERO).unwrap();
        stitcher.restore_corner(&draw(0, 0), (240, 60));
        for step in 1..20 {
            stitcher.push(
                mark(draw(step * 40, 0)),
                Duration::from_millis(step as u64 * 30),
            );
        }
        assert_rows(&stitcher.finish(), 0, 19 * 40);
    }

    #[test]
    fn keeps_the_window_that_was_not_scrolled() {
        let (_, picture) = scroll([500, 500], false);
        assert_eq!((picture.width, picture.height), (WIDTH, HEIGHT));
        assert_eq!(picture.row(200), draw(500, 0).row(200, 0..WIDTH));
    }
}
