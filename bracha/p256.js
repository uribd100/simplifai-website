// NIST P-256 public key from a private scalar, and point (de)compression. No dependencies, no import/export:
// the SAME file runs in the browser, in node (import "./p256.js") and in Apps Script (added as p256.gs).
// BigInt() is used instead of 123n literals, which the Apps Script editor may not parse.
// Not constant-time: it only ever handles the key of the person running it, or the shop's own new buyer key.
globalThis.P256 = (function () {
  var B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3), B4 = BigInt(4), B8 = BigInt(8);
  var P = BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff");
  var N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
  var B = BigInt("0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b");
  var GX = BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296");
  var GY = BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5");

  function mod(a) { var r = a % P; return r < B0 ? r + P : r; }
  function power(a, e) {
    var r = B1;
    for (a = mod(a); e > B0; e >>= B1) { if (e & B1) r = mod(r * a); a = mod(a * a); }
    return r;
  }
  // Jacobian coordinates [X, Y, Z]; Z = 0 is the point at infinity.
  function twice(q) {
    var X = q[0], Y = q[1], Z = q[2];
    var delta = mod(Z * Z), gamma = mod(Y * Y), beta = mod(X * gamma), alpha = mod(B3 * (X - delta) * (X + delta));
    var x = mod(alpha * alpha - B8 * beta);
    return [x, mod(alpha * (B4 * beta - x) - B8 * gamma * gamma), mod((Y + Z) * (Y + Z) - gamma - delta)];
  }
  function plusG(q) {
    var X = q[0], Y = q[1], Z = q[2];
    if (Z === B0) return [GX, GY, B1];
    var zz = mod(Z * Z), h = mod(GX * zz - X), r = mod(GY * Z * zz - Y);
    if (h === B0) return r === B0 ? twice(q) : [B0, B1, B0];
    var hh = mod(h * h), hhh = mod(h * hh), v = mod(X * hh), x = mod(r * r - hhh - B2 * v);
    return [x, mod(r * (v - x) - Y * hhh), mod(Z * h)];
  }

  function toBig(bytes) {
    var v = B0;
    for (var i = 0; i < bytes.length; i++) v = (v << B8) | BigInt(bytes[i] & 255);
    return v;
  }
  function bytes32(v) {
    var out = new Array(32);
    for (var i = 31; i >= 0; i--) { out[i] = Number(v & BigInt(255)); v >>= B8; }
    return out;
  }
  // The documented reduction: d = (seed as a big-endian integer mod (n - 1)) + 1, so 1 <= d <= n - 1 for every seed.
  function scalarFromSeed(seed) {
    if (!seed || seed.length !== 32) throw new Error("the seed must be 32 bytes");
    return (toBig(seed) % (N - B1)) + B1;
  }
  function publicPoint(d) {
    if (typeof d !== "bigint" || d < B1 || d >= N) throw new Error("scalar out of range");
    var q = [B0, B1, B0];
    for (var i = 255; i >= 0; i--) {
      q = twice(q);
      if ((d >> BigInt(i)) & B1) q = plusG(q);
    }
    var zi = power(q[2], P - B2), zi2 = mod(zi * zi);
    return { x: mod(q[0] * zi2), y: mod(q[1] * zi2 * zi) };
  }
  function compress(pt) { return [pt.y & B1 ? 3 : 2].concat(bytes32(pt.x)); }
  function decompress(bytes) {
    if (!bytes || bytes.length !== 33 || (bytes[0] !== 2 && bytes[0] !== 3)) return null;
    var x = toBig(Array.prototype.slice.call(bytes, 1));
    if (x >= P) return null;
    var rhs = mod(x * x * x - B3 * x + B), y = power(rhs, (P + B1) / B4);
    if (mod(y * y) !== rhs) return null;                         // no point of the curve has this x
    if (Number(y & B1) !== (bytes[0] & 1)) y = P - y;
    return { x: x, y: y };
  }
  return { P: P, N: N, scalarFromSeed: scalarFromSeed, publicPoint: publicPoint, compress: compress, decompress: decompress, bytes32: bytes32, toBig: toBig };
})();
