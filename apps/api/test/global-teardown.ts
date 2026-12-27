import { stopContainers } from './setup-containers';

export default async function globalTeardown(): Promise<void> {
  await stopContainers();
}
