//! Part of a window that is taken from another picture.

use std::ops::Range;

use super::frame::{PIXEL, Picture, is_near};

/// Rectangle of pixels and its place in the window.
pub struct Patch {
    columns: Range<usize>,
    top: usize,
    rows: Vec<Vec<u8>>,
}

impl Patch {
    /// Finds the smallest part of the top left corner that contains all differences of two pictures.
    ///
    /// - returns nothing if the pictures have different sizes or equal corners
    pub fn new(picture: &Picture, original: &Picture, corner: (usize, usize)) -> Option<Self> {
        if (picture.width, picture.height) != (original.width, original.height) {
            return None;
        }
        let (width, height) = (corner.0.min(picture.width), corner.1.min(picture.height));
        let mut area: Option<(Range<usize>, Range<usize>)> = None;
        for y in 0..height {
            for x in 0..width {
                let pixel = x..x + 1;
                if !is_near(picture.row(y, pixel.clone()), original.row(y, pixel)) {
                    let (columns, rows) = area.get_or_insert((x..x + 1, y..y + 1));
                    *columns = columns.start.min(x)..columns.end.max(x + 1);
                    *rows = rows.start.min(y)..rows.end.max(y + 1);
                }
            }
        }
        let (columns, rows) = area?;
        Some(Self {
            top: rows.start,
            rows: rows
                .map(|y| original.row(y, columns.clone()).to_vec())
                .collect(),
            columns,
        })
    }

    /// Replaces the pixels of a picture.
    pub fn apply(&self, picture: &mut Picture) {
        for (index, row) in self.rows.iter().enumerate() {
            let start = ((self.top + index) * picture.width + self.columns.start) * PIXEL;
            picture.pixels[start..start + row.len()].copy_from_slice(row);
        }
    }
}
