import type {SkinnedMesh} from 'three';
import type {MMDLoader} from 'three/examples/jsm/loaders/MMDLoader.js';
import {ModelResources} from './ModelResources';

// MMDLoader returns the mesh before its texture requests settle.
export async function loadOutfit(loader:MMDLoader,url:string) {
  const manager = loader.manager;
  let started = false;
  let failed = false;
  let complete!:()=>void;
  const finished = new Promise<void>(resolve=>{complete=resolve;});
  const previous = {onStart:manager.onStart,onLoad:manager.onLoad,onError:manager.onError};
  manager.onStart = ()=>{started = true;};
  manager.onLoad = complete;
  manager.onError = ()=>{failed = true;};
  try {
    const mesh = await new Promise<SkinnedMesh>((resolve,reject)=>loader.load(url,resolve,undefined,reject));
    if (started) await finished;
    if (failed) {
      new ModelResources(mesh).dispose();
      throw new Error('PMX texture load failed');
    }
    return mesh;
  } finally { Object.assign(manager,previous); }
}

export class OutfitLoader<T extends {resources?:ModelResources}> {
  private candidate?:T;
  private busy = false;
  get switching() { return this.busy || !!this.candidate; }

  async prepare(load:()=>Promise<SkinnedMesh>, initialize:(mesh:SkinnedMesh)=>Promise<T>, current?:ModelResources) {
    if (this.switching) throw Error('Outfit change pending');
    this.busy = true;
    try {
      const mesh = await load();
      try { this.candidate = await initialize(mesh); }
      catch(error) { new ModelResources(mesh).dispose(current); throw error; }
    } finally { this.busy = false; }
  }

  take() {
    const next = this.candidate;
    this.candidate = undefined;
    return next;
  }
  rollback(current?:ModelResources) { this.take()?.resources?.dispose(current); }
}
