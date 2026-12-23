/** In-place radix-2 FFT. `dir` is -1 for forward, +1 for inverse. Neither direction is scaled. */
export function fft(re: Float64Array, im: Float64Array, dir: 1 | -1): void {
  const n = re.length;
  if (n & (n - 1)) throw new Error('FFT length must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len *= 2) {
    const half = len / 2;
    for (let k = 0; k < half; k++) {
      const a = (dir * 2 * Math.PI * k) / len, c = Math.cos(a), s = Math.sin(a);
      for (let p = k; p < n; p += len) {
        const q = p + half, r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c;
        re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m;
      }
    }
  }
}
