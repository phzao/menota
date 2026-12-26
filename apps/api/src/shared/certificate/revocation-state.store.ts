import { Inject, Injectable } from '@nestjs/common';

import {
  SETTINGS_REPOSITORY,
  SettingsRepository,
} from '../settings/store/settings.repository';

import {
  deserializeRevocationState,
  EMPTY_REVOCATION_STATE,
  RevocationState,
  serializeRevocationState,
} from './revocation';

export const REVOCATION_STATE_STORE = 'REVOCATION_STATE_STORE';

export interface RevocationStateStore {
  load(): Promise<RevocationState>;
  save(state: RevocationState): Promise<void>;
}

@Injectable()
export class MemoryRevocationStateStore implements RevocationStateStore {
  async load(): Promise<RevocationState> {
    return EMPTY_REVOCATION_STATE;
  }

  async save(): Promise<void> {}
}

@Injectable()
export class DatabaseRevocationStateStore implements RevocationStateStore {
  constructor(
    @Inject(SETTINGS_REPOSITORY)
    private readonly settings: SettingsRepository,
  ) {}

  async load(): Promise<RevocationState> {
    return deserializeRevocationState(
      (await this.settings.read()).revocationState,
    );
  }

  async save(state: RevocationState): Promise<void> {
    await this.settings.saveRevocationState(serializeRevocationState(state));
  }
}
