"""Read avatars out of the Microsoft Rocketbox library (MIT licence, https://github.com/microsoft/Microsoft-Rocketbox)
and save the plain numbers we need (mesh, bones, skin weights, a few face expressions) as .npz.

  python -I export_avatar.py <Assets/Avatars dir> <out dir> <Group/Name> [<Group/Name> ...]

Needs Blender as a Python module (pip install bpy). Output space: metres, y up, the person faces +z, their left is +x."""
import bpy, os, sys
import numpy as np

SHAPES = ['HB_07_MouthSmile', 'AU_12_LipCornerPuller', 'AU_06_CheekRaiser', 'AU_26_JawDrop', 'AU_27_MouthStretch', 'AU_25_LipsPart', 'AK_25_JawOpen',
          'AA_VI_10_aa', 'AA_VI_13_O', 'AA_VI_11_E', 'AU_02_OuterBrowRaiser', 'AU_01_InnerBrowRaiser', 'AU_05_UpperLidRaiser', 'AU_45_Blink', 'AU_44_Squint', 'AU_10_UpperLipRaiser']


def ycol(m):            # Blender (z up, facing -y) -> game (y up, facing +z)
    m = np.asarray(m, dtype=np.float64)
    return np.stack([m[..., 0], m[..., 2], -m[..., 1]], axis=-1)


def export(src, out):
    name = os.path.basename(src)
    f = os.path.join(src, 'Export', name + '_facial.fbx')
    if not os.path.exists(f):
        f = os.path.join(src, 'Export', name + '.fbx')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=f)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    o = max(meshes, key=lambda m: len(m.data.vertices))
    for other in meshes:
        if other is not o:
            print('  other mesh', other.name, len(other.data.vertices))
    me = o.data
    me.calc_loop_triangles()
    M = np.array(o.matrix_world)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    P = ycol(co @ M[:3, :3].T + M[:3, 3])
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('loops', tl)
    tv = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tv)
    tm = np.empty(nt, dtype=np.int32); me.loop_triangles.foreach_get('material_index', tm)
    uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    cn = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
    R = M[:3, :3] / np.linalg.norm(M[:3, :3], axis=0)
    N = ycol(cn @ R.T)
    bones = [b.name for b in arm.data.bones]
    par = [bones.index(b.parent.name) if b.parent else -1 for b in arm.data.bones]
    A = np.array(arm.matrix_world)
    B = np.stack([A @ np.array(b.matrix_local) for b in arm.data.bones])            # rest matrices, Blender world space
    head = ycol(B[:, :3, 3])
    axes = np.stack([ycol(B[:, :3, k] / np.linalg.norm(B[:, :3, k], axis=1, keepdims=True)) for k in range(3)], axis=-1)   # columns = bone axes in game space
    gi = {g.index: g.name for g in o.vertex_groups}
    W = np.zeros((len(me.vertices), len(bones)), dtype=np.float32)
    for v in me.vertices:
        for g in v.groups:
            n = gi[g.group]
            if n in bones:
                W[v.index, bones.index(n)] += g.weight
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    sh, sn = [], []
    if me.shape_keys:
        for s in SHAPES:
            kb = me.shape_keys.key_blocks.get(s)
            if kb is None:
                print('  no shape', s); continue
            c = np.empty(len(me.vertices) * 3); kb.data.foreach_get('co', c)
            sh.append(ycol((c.reshape(-1, 3) - co) @ M[:3, :3].T)); sn.append(s)
    mats = [m.name for m in me.materials]
    np.savez_compressed(os.path.join(out, name + '.npz'), P=P.astype(np.float32), tri=tv.reshape(-1, 3), tuv=uv[tl].reshape(-1, 3, 2).astype(np.float32),
                        tn=N[tl].reshape(-1, 3, 3).astype(np.float32), tmat=tm, mats=np.array(mats), bones=np.array(bones), par=np.array(par), head=head.astype(np.float32),
                        axes=axes.astype(np.float32), W=W, shapes=np.array(sh, dtype=np.float32), shape_names=np.array(sn))
    print('OK', name, 'verts', len(P), 'tris', nt, 'height %.3f' % (P[:, 1].max() - P[:, 1].min()), 'feet y %.3f' % P[:, 1].min(), mats, 'shapes', len(sn))


if __name__ == '__main__':
    root, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(out, exist_ok=True)
    for n in names:
        try:
            export(os.path.join(root, n), out)
        except Exception as e:                                          # carry on with the others, but say so
            print('FAILED', n, type(e).__name__, str(e)[:200])
