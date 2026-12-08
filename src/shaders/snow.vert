precision highp float;

varying vec2 vWorldXZ;

// The frozen surface is flat. Everything that reads as depth, the grooves of a
// drawn line included, is shaded in the fragment stage from the carve map: the
// mesh would need a vertex every few centimetres to carry a 0.26 unit line as
// real geometry, and a 22 by 98 plane at that density is not worth paying for.
void main() {
  vec4 wpos = modelMatrix * vec4(position, 1.0);
  vWorldXZ  = wpos.xz;
  gl_Position = projectionMatrix * viewMatrix * wpos;
}
