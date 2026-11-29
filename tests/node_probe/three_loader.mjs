// Custom resolve hook: map bare specifier 'three' -> local three.module.min.js
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const THREE_PATH = pathToFileURL(path.resolve('web/vendor/three.module.min.js')).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') {
    return { url: THREE_PATH, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
