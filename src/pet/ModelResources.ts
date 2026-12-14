import type {AnimationMixer, SkinnedMesh, Texture} from 'three';

interface Disposable { dispose():void }

export class ModelResources {
  private readonly items = new Set<Disposable>();
  constructor(private mesh:SkinnedMesh, private mixer?:AnimationMixer | null) {
    this.items.add(mesh.geometry);
    if (mesh.skeleton) this.items.add(mesh.skeleton);
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      this.items.add(mat);
      for (const value of Object.values(mat)) this.texture(value);
      if ('uniforms' in mat && mat.uniforms) {
        for (const uniform of Object.values(mat.uniforms)) this.texture(uniform?.value);
      }
    }
  }
  private texture(value:unknown) {
    if ((value as Texture)?.isTexture) this.items.add(value as Texture);
    else if (Array.isArray(value)) for (const item of value) if (item?.isTexture) this.items.add(item);
  }
  dispose(retain?:ModelResources) {
    if (!this.items.size) return;
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.mesh);
    this.mesh.removeFromParent();
    for (const item of this.items) if (!retain?.items.has(item)) item.dispose();
    this.items.clear();
  }
}
