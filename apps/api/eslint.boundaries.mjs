import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = import.meta.dirname;
const MODULES = readdirSync(join(ROOT, 'src/modules'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

// What other modules may import besides `domain` and the Nest module.
const PUBLIC_FILES = {
  access: [
    'presentation/api-key.guard.ts',
    'presentation/current-api-key.decorator.ts',
    'presentation/require-permission.decorator.ts',
  ],
  issuer: ['presentation/issuer-profile-error.mapper.ts'],
};

// Contracts opened to a single consumer.
const SHARED_WITH = {
  events: {
    issuance: [
      'presentation/dto/issuance.dto.ts',
      'presentation/idempotency-key.decorator.ts',
      'presentation/issuance-error.mapper.ts',
    ],
  },
  settings: {
    access: [
      'application/api-key.service.ts',
      'application/panel-credential.service.ts',
    ],
  },
};

const DEEP_RELATIVE_PATH = {
  regex: '^(\\.\\./){3}',
  message: 'Use @shared, @modules or @config.',
};
const DATABASE_PACKAGES = {
  regex: '^(drizzle-orm|pg)(/|$)',
  message: 'Only infra may access the database.',
};
const SYSTEM_PACKAGES = {
  regex: '^node:(fs|child_process|http|https|http2|net|tls)(/|$)',
  message: 'Files, processes and network belong behind a port.',
};
const FRAMEWORK_PACKAGES = {
  regex: '^(@nestjs/|@fastify/|fastify$|nestjs-pino$)',
  message: 'The domain does not depend on the framework.',
};

const DOMAIN_PACKAGES = [
  DATABASE_PACKAGES,
  SYSTEM_PACKAGES,
  FRAMEWORK_PACKAGES,
];

const files = (layer) => `src/modules/*/${layer}/**/*`;
const UPPER_LAYERS = '{domain,application,presentation}';

const LAYER_ZONES = [
  {
    target: files('domain'),
    from: files('{application,infra,presentation}'),
    message: 'The domain does not know the other layers.',
  },
  {
    target: files('application'),
    from: files('{infra,presentation}'),
    message: 'Use a port from domain/ports.',
  },
  {
    target: files('presentation'),
    from: files('infra'),
    message: 'Call a use case from application.',
  },
  {
    target: files('infra'),
    from: files('presentation'),
    message: 'Infra does not know the HTTP layer.',
  },
  {
    target: files('{domain,application,infra,presentation}'),
    from: 'src/modules/*/*.module.ts',
    message: 'Only a Nest module may import another Nest module.',
  },
  {
    target: files(UPPER_LAYERS),
    from: 'src/shared/db',
    except: ['./backup/backup-policy.ts'],
    message: 'Only infra may access the database.',
  },
  {
    target: files(UPPER_LAYERS),
    from: 'src/shared/settings/store/{drizzle-*,settings-store.module}.ts',
    message: 'Use the port of the settings store.',
  },
  {
    target: ['src/shared', 'src/config'],
    from: 'src/modules',
    except: ['./dps/domain', './issuer/domain'],
    message: 'Shared code only knows the domain of dps and issuer.',
  },
];

const MODULE_ZONES = MODULES.flatMap((consumer) =>
  MODULES.filter((owner) => owner !== consumer).map((owner) => ({
    target: `src/modules/${consumer}`,
    from: `src/modules/${owner}`,
    except: [
      './domain',
      `./${owner}.module.ts`,
      ...(PUBLIC_FILES[owner] ?? []).map((file) => `./${file}`),
      ...(SHARED_WITH[consumer]?.[owner] ?? []).map((file) => `./${file}`),
    ],
    message: `This file is private to ${owner}.`,
  })),
);

const SPECS = ['**/*.spec.ts'];

const restrictedImports = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
});

export default [
  { rules: restrictedImports(DEEP_RELATIVE_PATH) },
  {
    files: ['src/**/*.ts'],
    ignores: SPECS,
    rules: {
      'import/no-restricted-paths': [
        'error',
        { basePath: ROOT, zones: [...LAYER_ZONES, ...MODULE_ZONES] },
      ],
    },
  },
  {
    files: ['src/modules/*/domain/**/*.ts'],
    ignores: SPECS,
    rules: restrictedImports(DEEP_RELATIVE_PATH, ...DOMAIN_PACKAGES),
  },
  {
    files: ['src/modules/*/application/**/*.ts'],
    ignores: SPECS,
    rules: restrictedImports(
      DEEP_RELATIVE_PATH,
      DATABASE_PACKAGES,
      SYSTEM_PACKAGES,
    ),
  },
  {
    files: ['src/modules/*/presentation/**/*.ts'],
    ignores: SPECS,
    rules: restrictedImports(DEEP_RELATIVE_PATH, DATABASE_PACKAGES),
  },
  // drizzle-kit and the global test setup load these without the aliases.
  {
    files: ['src/shared/db/schema/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/modules/issuer/domain/issuer.types.ts'],
    rules: restrictedImports(...DOMAIN_PACKAGES),
  },
];
