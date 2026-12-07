//! Pure image maths for the depth service: preprocessing, percentile normalisation and output size.

pub const INPUT_SIZE: u32 = 518;
pub const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
pub const STD: [f32; 3] = [0.229, 0.224, 0.225];

/// numpy.percentile with linear interpolation (the default method).
pub fn percentile(values: &[f32], p: f64) -> f32 {
    if values.is_empty() {
        return 0.0;
    }
    let mut v = values.to_vec();
    v.sort_by(|a, b| a.total_cmp(b));
    let rank = p.clamp(0.0, 100.0) / 100.0 * (v.len() - 1) as f64;
    let lo = rank.floor() as usize;
    let hi = rank.ceil() as usize;
    let t = rank - lo as f64;
    (v[lo] as f64 + (v[hi] as f64 - v[lo] as f64) * t) as f32
}

/// Scale raw depth to 0..=255 between the 1st and 99th percentiles (bright = closer).
pub fn normalize(depth: &[f32]) -> Vec<u8> {
    let lo = percentile(depth, 1.0);
    let hi = percentile(depth, 99.0);
    if hi - lo < 1e-6 {
        return vec![0; depth.len()];
    }
    depth
        .iter()
        .map(|d| (((d - lo) / (hi - lo)).clamp(0.0, 1.0) * 255.0).round_ties_even() as u8)
        .collect()
}

/// Output size: the source aspect ratio, at most 768px on the long edge, at least 16px.
pub fn output_size(w: u32, h: u32) -> (u32, u32) {
    let scale = (768.0 / w.max(h).max(1) as f64).min(1.0);
    let side = |n: u32| ((n as f64 * scale).round_ties_even() as u32).max(16);
    (side(w), side(h))
}

/// RGB bytes (already INPUT_SIZE x INPUT_SIZE) to a normalised CHW float tensor.
pub fn to_chw(rgb: &[u8]) -> Vec<f32> {
    let n = rgb.len() / 3;
    let mut out = vec![0.0f32; 3 * n];
    for (i, px) in rgb.chunks_exact(3).enumerate() {
        for c in 0..3 {
            out[c * n + i] = (px[c] as f32 / 255.0 - MEAN[c]) / STD[c];
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percentile_matches_numpy_linear() {
        // numpy.percentile([1,2,3,4], 1) == 1.03 ; 99 -> 3.97 ; 50 -> 2.5
        let v = [4.0, 1.0, 3.0, 2.0];
        assert!((percentile(&v, 1.0) - 1.03).abs() < 1e-5);
        assert!((percentile(&v, 99.0) - 3.97).abs() < 1e-5);
        assert!((percentile(&v, 50.0) - 2.5).abs() < 1e-6);
    }

    #[test]
    fn normalize_spreads_and_clips() {
        let v: Vec<f32> = (0..=100).map(|i| i as f32).collect();
        let n = normalize(&v);
        assert_eq!(n[0], 0); // below the 1st percentile clips to 0
        assert_eq!(n[100], 255); // above the 99th clips to 255
        assert_eq!(n[50], 128); // (50-1)/(99-1)*255 = 127.5 -> rounds half to even like numpy: 128
    }

    #[test]
    fn normalize_flat_depth_is_black() {
        assert_eq!(normalize(&[3.0; 10]), vec![0u8; 10]);
    }

    #[test]
    fn output_size_keeps_aspect_and_caps() {
        assert_eq!(output_size(1536, 1192), (768, 596)); // the size Gemini's smoke test produced
        assert_eq!(output_size(300, 200), (300, 200));
        assert_eq!(output_size(4000, 10), (768, 16));
    }

    #[test]
    fn to_chw_normalises_each_channel() {
        let n = (INPUT_SIZE * INPUT_SIZE) as usize;
        let rgb: Vec<u8> = std::iter::repeat([255u8, 0, 128]).take(n).flatten().collect();
        let t = to_chw(&rgb);
        assert_eq!(t.len(), 3 * n);
        assert!((t[0] - (1.0 - 0.485) / 0.229).abs() < 1e-5);
        assert!((t[n] - (0.0 - 0.456) / 0.224).abs() < 1e-5);
        assert!((t[2 * n + 7] - (128.0 / 255.0 - 0.406) / 0.225).abs() < 1e-5);
    }
}
