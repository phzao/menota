import { SetMetadata } from '@nestjs/common';

import type { Permission } from '@shared/access/permissions';

export const REQUIRED_PERMISSION = 'me-nota:required-permission';

export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION, permission);
