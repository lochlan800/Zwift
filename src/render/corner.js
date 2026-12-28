// Values that are the same all over a triangle ('flat' in the drawing programs) come from its last corner in WebGL. Windows and Macs draw with
// systems that take them from the first. To keep WebGL's way there, every such triangle takes a detour through one more stage of the chip (on
// Windows a geometry program: half as much time again), and houses, windows, cars and people all have flat values. So on those machines
// the first corner is asked for, and where the corners of a triangle differ its list starts with what was the last one: the picture is the same.
export let first = false;
export function firstCorner(renderer, phone) {
  const x = phone ? null : renderer.getContext().getExtension('WEBGL_provoking_vertex'); if (x) { x.provokingVertexWEBGL(x.FIRST_VERTEX_CONVENTION_WEBGL); first = true; } return first;
}
/** a list of corners, three to a triangle, changed in place */
export function turned(list) {
  if (first) for (let i = 2; i < list.length; i += 3) { const last = list[i]; list[i] = list[i - 1]; list[i - 1] = list[i - 2]; list[i - 2] = last; } return list;
}
