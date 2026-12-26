//! Search for the scrolled part of a window.

use std::ops::Range;

use super::{
    frame::{NOISE, PIXEL, Picture, STRIP, is_near},
    stitcher::Motion,
};

/// Smallest number of moved marks of a strip that belongs to the scrolled part.
const MIN_MOVED: usize = 20;

/// Smallest difference of a color channel at the border of a part of a window.
const BORDER: u8 = 3;

/// Part of the width of a window within which a border is searched behind a still background.
const SEARCH_PART: usize = 16;

/// Part of the moved marks of the most active strip after which other changes of a strip count.
const OWN_MOTION_PART: usize = 50;

/// What a column next to the scrolled part contains.
enum Column {
    /// It continues the previous column.
    Blank,
    /// It is the border of another part of the window.
    Border,
    /// It has details of its own.
    Details,
}

/// Returns the middle rows of a window, which do not contain its header and footer.
fn get_middle(picture: &Picture) -> Range<usize> {
    picture.height / 5..picture.height - picture.height / 5
}

/// Compares a column with the column next to it.
///
/// - a border differs from the next column in most rows of both pictures
/// - a blank column is equal to the next one in all rows of both pictures
fn get_column(pictures: [&Picture; 2], x: usize, next: usize) -> Column {
    let (mut different, mut noisy, mut all) = (0, 0, 0);
    for picture in pictures {
        for y in get_middle(picture) {
            let (a, b) = (picture.row(y, x..x + 1), picture.row(y, next..next + 1));
            let difference = a.iter().zip(b).map(|(a, b)| a.abs_diff(*b)).max();
            let difference = difference.unwrap_or(0);
            different += usize::from(difference >= BORDER);
            noisy += usize::from(difference > NOISE);
            all += 1;
        }
    }
    if different * 10 >= all * 9 {
        Column::Border
    } else if noisy == 0 {
        Column::Blank
    } else {
        Column::Details
    }
}

/// Finds the edge of the scrolled part on one side. The columns go from its inside to the window edge.
///
/// - continues over the columns that belong to a strip of the scrolled part or are blank
/// - stops at a border
/// - stops at a strip that moves differently, such as a scroll bar
/// - at a column with details — uses a border that is close behind it, otherwise stops
fn find_edge(
    pictures: [&Picture; 2],
    motions: &[Motion],
    is_scrolled: impl Fn(usize) -> bool,
    columns: impl Iterator<Item = usize>,
) -> Option<usize> {
    let limit = pictures[0].width / SEARCH_PART;
    let most_moved = motions.iter().map(|motion| motion.moved).max();
    let min_other = MIN_MOVED.max(most_moved.unwrap_or(0) / OWN_MOTION_PART);
    let mut previous: Option<usize> = None;
    let mut edge = None;
    for x in columns {
        let Some(next) = previous.replace(x) else {
            edge = Some(x);
            continue;
        };
        let strip = x / STRIP;
        let Motion { moved, other, .. } = motions[strip];
        if other >= min_other && other > moved {
            return edge;
        }
        let is_waiting = edge.is_some_and(|edge: usize| edge != next);
        match get_column(pictures, x, next) {
            Column::Border => return Some(next),
            Column::Blank if !is_waiting => edge = Some(x),
            _ if is_scrolled(strip) => edge = Some(x),
            _ if edge.is_some_and(|edge| edge.abs_diff(x) > limit) => return edge,
            _ => {}
        }
    }
    edge
}

/// Finds the columns that contain the scrolled part of a window.
///
/// - selects the strips whose marks have moved together with the contents
/// - extends them to the borders of this part of the window
/// - returns all columns if no strip has moved or its edges are not found
pub fn find_columns(first: &Picture, last: &Picture, motions: &[Motion]) -> Range<usize> {
    let is_scrolled = |strip: usize| {
        let Motion {
            moved,
            still,
            other,
        } = motions[strip];
        moved >= MIN_MOVED && moved * 2 >= other && moved * 2 >= still
    };
    let mut strips = (0..motions.len()).filter(|strip| is_scrolled(*strip));
    let Some(left) = strips.next() else {
        return 0..first.width;
    };
    let right = strips.next_back().unwrap_or(left);
    let pictures = [first, last];
    let start = find_edge(
        pictures,
        motions,
        is_scrolled,
        (0..first.columns(left).end).rev(),
    );
    let end = find_edge(
        pictures,
        motions,
        is_scrolled,
        first.columns(right).start..first.width,
    );
    let columns = start.unwrap_or(0)..end.map_or(first.width, |end| end + 1);
    if columns.is_empty() {
        0..first.width
    } else {
        columns
    }
}

/// Tells whether a picture shows an empty place behind the end of the contents.
///
/// - compares it with a picture at the end of the contents
/// - skips the rows at the edge of the window that are equal in both pictures
/// - checks that the next rows have one color
pub fn is_behind_end(
    picture: &Picture,
    settled: &Picture,
    columns: &Range<usize>,
    distance: usize,
    is_top: bool,
) -> bool {
    let place = |index: usize| {
        if is_top {
            index
        } else {
            picture.height - 1 - index
        }
    };
    let row =
        |picture: &'_ Picture, index: usize| picture.row(place(index), columns.clone()).to_vec();
    let start = (0..picture.height / 2)
        .find(|index| !is_near(&row(picture, *index), &row(settled, *index)))
        .unwrap_or(picture.height / 2);
    (start..start + distance).all(|index| {
        let row = row(picture, index);
        row.chunks_exact(PIXEL)
            .all(|pixel| is_near(pixel, &row[..PIXEL]))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_all_columns_without_edges() {
        let picture = Picture {
            width: STRIP * 4,
            height: 100,
            pixels: vec![255; STRIP * 4 * 100 * PIXEL],
        };
        let mut motions = vec![Motion::default(); 4];
        motions[1] = Motion {
            moved: MIN_MOVED * 2,
            still: 0,
            other: MIN_MOVED * 3,
        };
        let columns = find_columns(&picture, &picture, &motions);
        assert_eq!(columns, 0..picture.width);
    }
}
