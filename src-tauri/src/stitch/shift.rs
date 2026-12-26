//! Search for the distance between two pictures of the same window.

use std::collections::HashMap;

use super::{
    canvas::Canvas,
    frame::{Frame, Levels, MARK, mix},
};

/// Number of groups of strips whose rows vote for the distance.
pub const BANDS: usize = 12;

/// Number of equal rows after which a row does not vote.
const MAX_REPEATS: usize = 16;

/// Number of distances with the most votes that are checked.
const CANDIDATES: usize = 8;

/// Smallest number of votes for a distance that is checked.
const MIN_VOTES: u32 = 12;

/// Share of the unchanged marks with which the window counts as not scrolled.
const STILL_SHARE: f64 = 0.9;

/// Comparison of two pictures at one distance. Counts only the marks that carry information.
#[derive(Clone, Copy, Debug, Default)]
struct Check {
    shift: i32,
    /// Number of marks that are equal.
    equal: usize,
    /// Number of marks that are compared.
    all: usize,
    /// Number of separate places in which the marks differ.
    places: usize,
    /// Number of rows that both pictures contain.
    rows: usize,
    /// Whether the strips with equal marks also have many details that do not move.
    has_still_background: bool,
}

impl Check {
    /// Returns the share of the equal marks.
    fn share(&self) -> f64 {
        if self.all == 0 {
            0.0
        } else {
            self.equal as f64 / self.all as f64
        }
    }
}

/// Kind of the comparison.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// The previous picture, before the first movement.
    First,
    /// The previous picture.
    Near,
    /// The last picture with a known place, after which there were pictures without a place.
    Lost,
    /// The known rows of the long picture.
    Far,
}

/// Result of the search.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shift {
    /// The pictures are equal.
    Same,
    /// The pictures differ only in a small part, and nothing is scrolled.
    Changed,
    /// The row `y` of the current picture is the row `y + shift` of the reference.
    Moved(i32),
    /// There is no reliable distance.
    Unknown,
}

/// Returns the hashes of the rows of each band, or zero for a row that is equal to the previous one.
pub fn get_band_rows(frame: &Frame) -> Vec<Vec<u64>> {
    let strips = frame.picture.strips();
    let size = strips.div_ceil(BANDS).max(1);
    (0..strips)
        .step_by(size)
        .map(|start| {
            let end = (start + size).min(strips);
            let row = |y| (start..end).fold(3, |hash, strip| mix(hash, frame.row(strip, y)));
            let mut previous = None;
            (0..frame.picture.height)
                .map(|y| {
                    let hash = row(y);
                    let is_repeated = previous.replace(hash) == Some(hash);
                    if is_repeated { 0 } else { hash }
                })
                .collect()
        })
        .collect()
}

/// Places of the rows of a picture by their hashes, separately for each band.
#[derive(Default)]
pub struct RowMap(HashMap<(usize, u64), Vec<i32>>);

impl RowMap {
    /// Adds a row of a band.
    pub fn add(&mut self, band: usize, hash: u64, y: i32) {
        if hash == 0 {
            return;
        }
        let places = self.0.entry((band, hash)).or_default();
        if places.len() <= MAX_REPEATS && !places.contains(&y) {
            places.push(y);
        }
    }

    /// Returns the distances for which the most rows vote, starting with the most votes.
    ///
    /// - ignores the rows that repeat too often
    /// - ignores the rows that stay in their place, if the map has the rows of one picture
    pub fn vote(&self, bands: &[Vec<u64>], ignored: Option<i32>) -> Vec<i32> {
        let mut votes: HashMap<i32, u32> = HashMap::new();
        for (band, rows) in bands.iter().enumerate() {
            for (y, hash) in rows.iter().enumerate().filter(|(_, hash)| **hash != 0) {
                let Some(places) = self.0.get(&(band, *hash)) else {
                    continue;
                };
                let y = y as i32;
                if places.len() > MAX_REPEATS
                    || ignored.is_some_and(|shift| places.contains(&(y + shift)))
                {
                    continue;
                }
                for place in places {
                    *votes.entry(place - y).or_default() += 1;
                }
            }
        }
        let mut votes: Vec<_> = votes
            .into_iter()
            .filter(|(_, count)| *count >= MIN_VOTES)
            .collect();
        votes.sort_by_key(|(shift, count)| (std::cmp::Reverse(*count), *shift));
        votes.truncate(CANDIDATES);
        votes.into_iter().map(|(shift, _)| shift).collect()
    }
}

/// Counts the separate places among the marks that differ. The marks go from top to bottom.
fn count_places(different: &[(usize, usize)]) -> usize {
    let mut open: Vec<(usize, usize, usize)> = Vec::new();
    let mut count = 0;
    for &(y, strip) in different {
        let place = open.iter_mut().find(|(left, right, last)| {
            strip + 2 >= *left && strip <= *right + 2 && y - *last <= MARK
        });
        match place {
            Some((left, right, last)) => {
                *left = strip.min(*left);
                *right = strip.max(*right);
                *last = y;
            }
            None => {
                open.push((strip, strip, y));
                count += 1;
            }
        }
    }
    count
}

/// Compares the changed rows of two pictures at a distance.
///
/// - skips the marks without details that are equal
/// - skips the marks that have not changed since the previous picture
fn check(
    reference: &Frame,
    current: &Frame,
    strips: &[usize],
    (top, bottom): (usize, usize),
    shift: i32,
    still: &Frame,
) -> Check {
    let start = (top as i32).max(top as i32 - shift) as usize;
    let end = (bottom as i32).min(bottom as i32 - shift) - MARK as i32;
    let mut result = Check {
        shift,
        ..Check::default()
    };
    let Ok(end) = usize::try_from(end) else {
        return result;
    };
    if end <= start {
        return result;
    }
    result.rows = end - start;
    let mut different = Vec::new();
    let mut counts = vec![(0, 0); strips.len()];
    for y in start..end {
        let other = (y as i32 + shift) as usize;
        for (&strip, (equal, still_marks)) in strips.iter().zip(&mut counts) {
            let is_blank = current.is_flat(strip, y)
                && reference.is_flat(strip, other)
                && current.row(strip, y) == reference.row(strip, other);
            if is_blank {
                continue;
            }
            if current.mark(strip, y) == still.mark(strip, y) {
                *still_marks += usize::from(!current.is_flat(strip, y));
                continue;
            }
            result.all += 1;
            if current.mark(strip, y) == reference.mark(strip, other)
                || current.is_near(y, reference, other, strip, MARK)
            {
                result.equal += 1;
                *equal += 1;
            } else {
                different.push((y, strip));
            }
        }
    }
    result.places = count_places(&different);
    let still = counts
        .iter()
        .filter(|(equal, _)| *equal >= MARK * 2)
        .map(|(_, still)| still)
        .sum::<usize>();
    result.has_still_background = still * 5 >= result.equal;
    result
}

/// Returns the first and the last rows in which the pictures differ.
fn find_changed_rows(
    reference: &Frame,
    current: &Frame,
    strips: &[usize],
) -> Option<(usize, usize)> {
    let is_changed = |y: &usize| {
        strips.iter().any(|&strip| {
            current.row(strip, *y) != reference.row(strip, *y)
                && !current.is_near(*y, reference, *y, strip, 1)
        })
    };
    let rows = 0..current.picture.height;
    let first = rows.clone().find(is_changed)?;
    let last = rows.rev().find(is_changed)?;
    Some((first, last))
}

/// Returns the share of the marks with details that have not changed.
fn get_still_share(reference: &Frame, current: &Frame, strips: &[usize]) -> f64 {
    let (mut still, mut all) = (0usize, 0usize);
    for &strip in strips {
        for y in 0..=current.picture.height - MARK {
            if current.is_flat(strip, y) && reference.is_flat(strip, y) {
                continue;
            }
            all += 1;
            if current.mark(strip, y) == reference.mark(strip, y)
                || current.is_near(y, reference, y, strip, MARK)
            {
                still += 1;
            }
        }
    }
    if all == 0 {
        1.0
    } else {
        still as f64 / all as f64
    }
}

/// Tells whether the best distance is reliable.
///
/// - requires that the pictures share enough rows and marks
/// - requires that the best distance is several times better than the next one
/// - is stricter for a small common part and for a reference that is not the previous picture
/// - is less strict for the first movement, when the parts that move differently are not known yet
/// - with a still background — accepts more differences if no other distance has nearly as many equal marks
fn is_reliable(best: &Check, others: &[Check], changed_rows: usize, kind: Kind) -> bool {
    let next = others.first().map_or(0.0, Check::share);
    let is_far = kind == Kind::Far;
    let is_strict = is_far || kind == Kind::Lost || best.rows * 5 < changed_rows * 2;
    let share = best.share();
    if best.equal < if is_strict { 400 } else { 60 } {
        return false;
    }
    let most_equal = others.iter().map(|check| check.equal).max().unwrap_or(0);
    let is_in_front = kind != Kind::Far
        && best.has_still_background
        && share > if kind == Kind::Lost { 0.75 } else { 0.45 }
        && next < share / 3.0
        && best.equal >= 800
        && best.equal * 2 >= most_equal * 5;
    if is_in_front {
        return true;
    }
    if share < 0.6 {
        return false;
    }
    let ratio = (1.0 - next) / (1.0 - share).max(0.002);
    let is_exact = ratio >= 5.0 && share > if is_strict { 0.97 } else { 0.85 } && best.places <= 8;
    let is_clear = ratio >= 2.5 && best.places <= if is_strict { 3 } else { 8 };
    let is_only = best.equal >= 400 && share > 0.8 && next < share / 3.0;
    let is_first = kind == Kind::First && best.equal > 200 && share > 0.8 && next < share - 0.1;
    is_exact || is_clear || is_only || is_first
}

/// Selects the best distance if it is reliable.
fn select(mut checks: Vec<Check>, changed_rows: usize, kind: Kind) -> Option<i32> {
    checks.sort_by(|a, b| b.share().total_cmp(&a.share()));
    checks.retain(|check| check.rows * 4 >= changed_rows);
    let (best, others) = checks.split_first()?;
    is_reliable(best, others, changed_rows, kind).then_some(best.shift)
}

/// Finds how far the contents of a window have moved since the previous picture.
///
/// - compares only the given strips
/// - checks the distances for which the most rows vote
/// - ignores the distances with which the pictures have too few common rows
pub fn find_shift(
    previous: &Frame,
    current: &Frame,
    strips: &[usize],
    bands: &[Vec<u64>],
    kind: Kind,
) -> Shift {
    let Some((first, last)) = find_changed_rows(previous, current, strips) else {
        return Shift::Same;
    };
    let checks = suggest(previous, bands)
        .into_iter()
        .filter(|shift| *shift != 0)
        .map(|shift| {
            check(
                previous,
                current,
                strips,
                (first, last + 1),
                shift,
                previous,
            )
        })
        .collect();
    if let Some(shift) = select(checks, last - first, kind) {
        return Shift::Moved(shift);
    }
    if get_still_share(previous, current, strips) >= STILL_SHARE {
        return Shift::Changed;
    }
    Shift::Unknown
}

/// Finds the position of a picture among the known rows.
///
/// - takes for each suggested position the closest known picture
/// - compares only the middle rows, because the edges of a window can stay in their place
pub fn find_position(
    canvas: &Canvas,
    previous: &Frame,
    current: &Frame,
    strips: &[usize],
    bands: &[Vec<u64>],
    levels: &Levels,
) -> Option<i32> {
    let height = current.picture.height;
    let rows = (height / 5, height - height / 5);
    let checks = canvas
        .suggest(bands)
        .into_iter()
        .filter_map(|position| {
            let (start, view) = canvas.view(position)?;
            let reference = Frame::new(view, levels);
            let result = check(
                &reference,
                current,
                strips,
                rows,
                position - start,
                previous,
            );
            Some(Check {
                shift: position,
                ..result
            })
        })
        .collect();
    select(checks, rows.1 - rows.0, Kind::Far)
}

/// Returns the distances between two pictures for which the most rows vote.
fn suggest(reference: &Frame, bands: &[Vec<u64>]) -> Vec<i32> {
    let mut map = RowMap::default();
    for (band, rows) in get_band_rows(reference).iter().enumerate() {
        for (y, hash) in rows.iter().enumerate() {
            map.add(band, *hash, y as i32);
        }
    }
    map.vote(bands, Some(0))
}
