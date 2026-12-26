//! @see https://docs.rs/png/latest/png/struct.Encoder.html
//! @see https://docs.rs/png/latest/png/struct.StreamWriter.html
//! @see https://www.w3.org/TR/png-3/#11pHYs

use std::io::Write;

use png::{
    BitDepth, ColorType, Compression, Encoder, EncodingError, PixelDimensions, SrgbRenderingIntent,
    Unit,
};

use super::{frame::PIXEL, stitcher::LongPicture};

/// Number of pixels per meter of a picture whose pixel is one point on the screen.
const PIXELS_PER_METER: f64 = 72.0 / 0.0254;

/// Largest value of a color channel.
const OPAQUE: u8 = 255;

/// Converts a premultiplied BGRA pixel to RGBA.
fn to_rgba(pixel: &[u8]) -> [u8; PIXEL] {
    let alpha = pixel[3];
    let restore = |value: u8| match alpha {
        0 | OPAQUE => value,
        _ => (u32::from(value) * u32::from(OPAQUE) / u32::from(alpha)).min(u32::from(OPAQUE)) as u8,
    };
    [
        restore(pixel[2]),
        restore(pixel[1]),
        restore(pixel[0]),
        alpha,
    ]
}

/// Writes the long picture as a PNG file.
///
/// - saves the number of pixels per point as the resolution
/// - writes the rows one by one
pub fn encode(picture: &LongPicture, scale: f64) -> Result<Vec<u8>, EncodingError> {
    let mut data = Vec::new();
    let mut encoder = Encoder::new(&mut data, picture.width as u32, picture.height as u32);
    encoder.set_color(ColorType::Rgba);
    encoder.set_depth(BitDepth::Eight);
    encoder.set_compression(Compression::Fast);
    encoder.set_source_srgb(SrgbRenderingIntent::Perceptual);
    let density = (scale * PIXELS_PER_METER).round() as u32;
    encoder.set_pixel_dims(Some(PixelDimensions {
        xppu: density,
        yppu: density,
        unit: Unit::Meter,
    }));
    let mut writer = encoder.write_header()?;
    let mut stream = writer.stream_writer()?;
    for y in 0..picture.height {
        let row: Vec<u8> = picture
            .row(y)
            .chunks_exact(PIXEL)
            .flat_map(to_rgba)
            .collect();
        stream.write_all(&row)?;
    }
    stream.finish()?;
    writer.finish()?;
    Ok(data)
}
