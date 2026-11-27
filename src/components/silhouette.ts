// Body outlines in a 200 x 400 box, built from landmark points and smoothed.
type P = [number, number];

function smooth(points: P[]) {
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = points.length;
  const start = mid(points[n - 1], points[0]);
  let d = `M${start[0]} ${start[1]}`;
  for (let i = 0; i < n; i++) {
    const m = mid(points[i], points[(i + 1) % n]);
    d += `Q${points[i][0]} ${points[i][1]} ${m[0]} ${m[1]}`;
  }
  return d + 'Z';
}

// Left half of the front view, neck to crotch, arms held out in an A as the scan asks.
// The right half is its mirror.
const HALF: P[] = [
  [93, 56], [84, 66], [60, 74], [48, 102], [34, 150], [22, 196], [16, 214], [26, 222],
  [34, 206], [46, 166], [60, 126], [66, 118], [69, 160], [64, 202], [65, 252], [71, 302], [73, 342],
  [77, 378], [70, 391], [95, 391], [91, 374], [93, 300], [100, 228],
];

export const FRONT_BODY = smooth([
  ...HALF,
  ...HALF.slice(0, -1).reverse().map(([x, y]): P => [200 - x, y]),
]);

export const SIDE_BODY = smooth([
  [90, 54], [80, 76], [77, 120], [83, 160], [73, 200], [79, 250], [85, 300], [79, 342],
  [85, 378], [80, 391], [124, 391], [121, 381], [103, 374], [105, 320], [109, 296],
  [113, 240], [117, 184], [120, 122], [113, 78], [107, 56],
]);

export const SIDE_ARM = smooth([[92, 78], [106, 80], [108, 150], [104, 224], [92, 226], [90, 150]]);

export const HEAD = { cx: 100, cy: 33, rx: 17, ry: 21 };
