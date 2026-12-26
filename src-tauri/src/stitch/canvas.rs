//! Rows of the long picture that are already known.

use std::collections::BTreeMap;

use super::{
    frame::{Frame, PIXEL, Picture},
    shift::{RowMap, get_band_rows},
};

/// Number of rows of a block of memory.
const BLOCK: i32 = 256;

/// Block of consecutive rows.
struct Block {
    pixels: Vec<u8>,
    /// Distance of each row from the edge of the picture that it was taken from, or none.
    depths: Vec<Option<usize>>,
}

/// Rows of the long picture. The first row of the first picture has the number zero.
pub struct Canvas {
    width: usize,
    height: usize,
    blocks: BTreeMap<i32, Block>,
    map: RowMap,
    /// First and last positions of the pictures that were written.
    range: Option<(i32, i32)>,
}

impl Canvas {
    /// Creates a canvas without rows for pictures of one size.
    pub fn new(width: usize, height: usize) -> Self {
        Self {
            width,
            height,
            blocks: BTreeMap::new(),
            map: RowMap::default(),
            range: None,
        }
    }

    /// Returns the distance from the edge at which a row is not replaced any more.
    pub fn margin(&self) -> usize {
        self.height / 4
    }

    /// Writes the rows of a picture.
    ///
    /// - writes the rows that are not known yet
    /// - replaces the rows that were closer to the edge of their picture, up to the margin
    pub fn write(&mut self, frame: &Frame, position: i32) {
        let bytes = self.width * PIXEL;
        for y in 0..self.height {
            let depth = y.min(self.height - 1 - y).min(self.margin());
            let row = position + y as i32;
            let block = self
                .blocks
                .entry(row.div_euclid(BLOCK))
                .or_insert_with(|| Block {
                    pixels: vec![0; bytes * BLOCK as usize],
                    depths: vec![None; BLOCK as usize],
                });
            let index = row.rem_euclid(BLOCK) as usize;
            if block.depths[index].is_none_or(|known| known < depth) {
                block.depths[index] = Some(depth);
                block.pixels[index * bytes..(index + 1) * bytes]
                    .copy_from_slice(frame.picture.row(y, 0..self.width));
            }
        }
        self.range = Some(match self.range {
            Some((first, last)) => (first.min(position), last.max(position)),
            None => (position, position),
        });
        for (band, rows) in get_band_rows(frame).iter().enumerate() {
            for (y, hash) in rows.iter().enumerate() {
                self.map.add(band, *hash, position + y as i32);
            }
        }
    }

    /// Returns the pixels of a row, or nothing if it is not known.
    pub fn row(&self, row: i32) -> Option<&[u8]> {
        let block = self.blocks.get(&row.div_euclid(BLOCK))?;
        let index = row.rem_euclid(BLOCK) as usize;
        block.depths[index]?;
        let bytes = self.width * PIXEL;
        Some(&block.pixels[index * bytes..(index + 1) * bytes])
    }

    /// Returns the positions at which a picture with these rows can be.
    pub fn suggest(&self, bands: &[Vec<u64>]) -> Vec<i32> {
        self.map.vote(bands, None)
    }

    /// Returns the known picture that is the closest to a position.
    ///
    /// - moves the position so that all rows of the picture are known
    /// - returns nothing if some of the rows are not known
    pub fn view(&self, position: i32) -> Option<(i32, Picture)> {
        let (first, last) = self.range?;
        let position = position.clamp(first, last);
        let mut pixels = Vec::with_capacity(self.width * self.height * PIXEL);
        for y in 0..self.height {
            pixels.extend_from_slice(self.row(position + y as i32)?);
        }
        let picture = Picture {
            width: self.width,
            height: self.height,
            pixels,
        };
        Some((position, picture))
    }
}
