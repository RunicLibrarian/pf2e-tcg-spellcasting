import './styles.css';
import { MODULE_ID } from './constants';
import { ExampleApp } from './ui/ExampleApp';
import { forceDrawHand, registerSpellHandHooks } from './spell-hand';

interface ModuleApi {
  version: string;
  open: () => void;
  forceDrawHand: (actorId?: string) => Promise<boolean>;
}

Hooks.once('init', () => {
  console.log(`${MODULE_ID} | init`);
  registerSpellHandHooks();
});

Hooks.once('ready', () => {
  const module = game.modules.get(MODULE_ID);
  const version = module?.version ?? '0.0.0';
  const api: ModuleApi = { version, open: () => ExampleApp.open(), forceDrawHand };
  // `api` is the Foundry convention for a public API, but isn't a typed field on Module.
  if (module) (module as { api?: ModuleApi }).api = api;
  console.log(`${MODULE_ID} | ready (v${version})`);
});
