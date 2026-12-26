//! Picture of a window with the marks that are used to find its place.

use std::ops::Range;

/// Number of bytes of a pixel.
pub const PIXEL: usize = 4;

/// Width of a vertical strip in pixels. The strips are compared separately.
pub const STRIP: usize = 16;

/// Number of consecutive rows of a strip that form a mark.
pub const MARK: usize = 12;

/// Largest difference of a color channel that counts as noise.
pub const NOISE: u8 = 6;

/// Number of values of a color channel that get the same rough level.
const LEVEL: usize = 32;

/// Multiplier of the hash function.
const PRIME: u64 = 0x9E37_79B9_7F4A_7C15;

/// Adds a value to a hash.
pub fn mix(hash: u64, value: u64) -> u64 {
    let hash = (hash ^ value).wrapping_mul(PRIME);
    hash ^ (hash >> 29)
}

/// Picture with premultiplied BGRA pixels and without gaps between the rows.
#[derive(Clone)]
pub struct Picture {
    pub width: usize,
    pub height: usize,
    pub pixels: Vec<u8>,
}

impl Picture {
    /// Returns the bytes of a part of a row.
    pub fn row(&self, y: usize, columns: Range<usize>) -> &[u8] {
        let start = y * self.width * PIXEL;
        &self.pixels[start + columns.start * PIXEL..start + columns.end * PIXEL]
    }

    /// Returns the number of strips. The last strip can be narrower.
    pub fn strips(&self) -> usize {
        self.width.div_ceil(STRIP)
    }

    /// Returns the columns of a strip.
    pub fn columns(&self, strip: usize) -> Range<usize> {
        strip * STRIP..((strip + 1) * STRIP).min(self.width)
    }
}

/// Tells whether two rows of pixels are equal within the noise.
pub fn is_near(a: &[u8], b: &[u8]) -> bool {
    a == b || a.iter().zip(b).all(|(a, b)| a.abs_diff(*b) <= NOISE)
}

/// Rough levels of the values of each color channel.
pub struct Levels([[u8; 256]; 3]);

impl Levels {
    /// Selects the borders of the levels for a picture.
    ///
    /// - counts the values of each channel
    /// - moves the borders to the place with the fewest values near them
    pub fn new(picture: &Picture) -> Self {
        let mut counts = [[0u32; 256]; 3];
        for pixel in picture.pixels.chunks_exact(PIXEL) {
            for (count, value) in counts.iter_mut().zip(pixel) {
                count[usize::from(*value)] += 1;
            }
        }
        Self(counts.map(|count| {
            let near = |offset: usize| -> u32 {
                (0..256)
                    .filter(|value| {
                        let place = (value + offset) % LEVEL;
                        place < usize::from(NOISE) || place >= LEVEL - usize::from(NOISE)
                    })
                    .map(|value| count[value])
                    .sum()
            };
            let offset = (0..LEVEL).min_by_key(|offset| near(*offset)).unwrap_or(0);
            std::array::from_fn(|value| ((value + offset) / LEVEL) as u8)
        }))
    }

    /// Returns the rough color of a pixel as one number.
    fn get(&self, pixel: &[u8]) -> u64 {
        let [blue, green, red] = &self.0;
        u64::from(blue[usize::from(pixel[0])])
            | u64::from(green[usize::from(pixel[1])]) << 8
            | u64::from(red[usize::from(pixel[2])]) << 16
    }
}

/// Picture with the hashes of its strips.
pub struct Frame {
    pub picture: Picture,
    /// Hash of each row of each strip.
    rows: Vec<u64>,
    /// Hash of the mark that starts at each row of each strip.
    marks: Vec<u64>,
    /// Whether all rows of the mark are equal.
    flat: Vec<bool>,
}

impl Frame {
    /// Calculates the hashes of a picture that is at least as high as a mark.
    pub fn new(picture: Picture, levels: &Levels) -> Self {
        let (height, strips) = (picture.height, picture.strips());
        let mut rows = vec![0; strips * height];
        for y in 0..height {
            let row = picture.row(y, 0..picture.width);
            for (strip, pixels) in row.chunks(STRIP * PIXEL).enumerate() {
                rows[strip * height + y] = pixels
                    .chunks_exact(PIXEL)
                    .fold(1, |hash, pixel| mix(hash, levels.get(pixel)));
            }
        }
        let mut marks = vec![0; rows.len()];
        let mut flat = vec![true; rows.len()];
        for strip in 0..strips {
            let start = strip * height;
            for y in start..=start + height - MARK {
                let mark = &rows[y..y + MARK];
                marks[y] = mark.iter().fold(7, |hash, row| mix(hash, *row));
                flat[y] = mark.iter().all(|row| *row == mark[0]);
            }
        }
        Self {
            picture,
            rows,
            marks,
            flat,
        }
    }

    /// Returns the hash of a row of a strip.
    pub fn row(&self, strip: usize, y: usize) -> u64 {
        self.rows[strip * self.picture.height + y]
    }

    /// Returns the hash of the mark of a strip that starts at a row.
    pub fn mark(&self, strip: usize, y: usize) -> u64 {
        self.marks[strip * self.picture.height + y]
    }

    /// Tells whether all rows of the mark that starts at a row are equal.
    pub fn is_flat(&self, strip: usize, y: usize) -> bool {
        self.flat[strip * self.picture.height + y]
    }

    /// Tells whether several rows of a strip are equal to the rows of another picture within the noise.
    pub fn is_near(
        &self,
        y: usize,
        other: &Self,
        other_y: usize,
        strip: usize,
        rows: usize,
    ) -> bool {
        let columns = self.picture.columns(strip);
        (0..rows).all(|row| {
            is_near(
                self.picture.row(y + row, columns.clone()),
                other.picture.row(other_y + row, columns.clone()),
            )
        })
    }
}
