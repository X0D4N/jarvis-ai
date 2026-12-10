// Can this model call tools? The catalog leaves `supportsTools` unset on every built-in entry, so the app has been
// assuming yes. This says it out loud, per provider, with a place to record exceptions, so the router's tool rule is a
// real check rather than a field that never arrives.
//
// Order of truth: what the model says about itself (local servers do report it), then an entry for that exact model,
// then the provider's row, then the default.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function load(file = path.join(here, 'toolcaps.json')) {
  try {
    const t = JSON.parse(readFileSync(file, 'utf8'));
    return {
      fallback: typeof t.default === 'boolean' ? t.default : true,
      providers: t.providers ?? {},
      models: t.models ?? {},
    };
  } catch {
    // A broken table must not take the app down: fall back to the app's existing behaviour.
    return { fallback: true, providers: {}, models: {} };
  }
}

const TABLE = load();

/** true, false, or undefined when nothing here knows. `undefined` means "assume it can". */
export function toolSupport(model, table = TABLE) {
  if (model?.supportsTools === true) return true;
  if (model?.supportsTools === false) return false;
  const provider = String(model?.provider ?? '').toLowerCase();
  const exact = table.models?.[`${provider}/${model?.id}`];
  if (typeof exact === 'boolean') return exact;
  const byProvider = table.providers?.[provider];
  if (typeof byProvider === 'boolean') return byProvider;
  return typeof table.fallback === 'boolean' ? table.fallback : undefined;
}

/** The table in force, for tests and for showing a reason in the picker. */
export const toolTable = () => TABLE;
