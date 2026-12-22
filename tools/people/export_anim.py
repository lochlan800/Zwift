"""Read recorded movements out of the Microsoft Rocketbox library (MIT licence) and save plain numbers as .npz.
  python -I export_anim.py <out dir> <clip.fbx> [<clip.fbx> ...]
Per clip: every bone's rotation matrix per frame (game space: y up, facing +z, left +x), pelvis position, frame rate."""
import bpy, os, sys
import numpy as np

C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64)      # Blender -> game axes


def export(f, out):
    name = os.path.basename(f).replace('.max.fbx', '').replace('.fbx', '').replace(' ', '_')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=f)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    sc = bpy.context.scene
    acts = [a for a in bpy.data.actions]
    f0 = int(min(a.frame_range[0] for a in acts)); f1 = int(max(a.frame_range[1] for a in acts))
    bones = [b.name for b in arm.data.bones]
    par = [bones.index(b.parent.name) if b.parent else -1 for b in arm.data.bones]
    F = f1 - f0 + 1
    R = np.zeros((F, len(bones), 3, 3), dtype=np.float32); T = np.zeros((F, len(bones), 3), dtype=np.float32)
    pbs = [arm.pose.bones[n] for n in bones]
    for i in range(F):
        sc.frame_set(f0 + i)
        A = np.array(arm.matrix_world)
        M = np.stack([A @ np.array(pb.matrix) for pb in pbs])
        r = M[:, :3, :3]; r = r / np.linalg.norm(r, axis=1, keepdims=True)
        R[i] = np.einsum('ij,bjk->bik', C, r); T[i] = M[:, :3, 3] @ C.T
    A = np.array(arm.matrix_world)
    B = np.stack([A @ np.array(b.matrix_local) for b in arm.data.bones]); r = B[:, :3, :3]; r = r / np.linalg.norm(r, axis=1, keepdims=True)
    np.savez_compressed(os.path.join(out, name + '.npz'), R=R, T=T, fps=sc.render.fps, bones=np.array(bones), par=np.array(par),
                        rest_R=np.einsum('ij,bjk->bik', C, r).astype(np.float32), rest_T=(B[:, :3, 3] @ C.T).astype(np.float32))
    k = [bones.index('Bip01 ' + s) for s in ('Pelvis', 'L UpperArm', 'R UpperArm', 'L Forearm', 'R Forearm', 'L Thigh', 'R Thigh', 'Spine2')]
    loop = np.degrees(np.arccos(np.clip((np.einsum('bij,bij->b', R[0, k], R[-1, k]) - 1) / 2, -1, 1))).max()
    print('OK %-34s fps %d frames %d (%.1f s) loop gap %.0f deg, drift %.2f m' % (name, sc.render.fps, F, F / sc.render.fps, loop, np.linalg.norm((T[-1] - T[0])[0, [0, 2]])))


if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for f in sys.argv[2:]:
        try:
            export(f, out)
        except Exception as e:
            print('FAILED', f, type(e).__name__, str(e)[:200])
