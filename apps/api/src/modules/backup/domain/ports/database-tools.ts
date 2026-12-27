export const DATABASE_TOOLS = 'DATABASE_TOOLS';

// Failures arrive as ManualBackupError.
export interface DatabaseTools {
  knownMigrations(): number;
  // Refuses tools whose major version differs from the server.
  assertCompatible(): Promise<void>;
  dump(signal: AbortSignal): Promise<Buffer>;
  // Returns the file name of the encrypted copy.
  saveSafetyCopy(signal: AbortSignal): Promise<string>;
  load(dump: Buffer, signal: AbortSignal): Promise<void>;
  migrate(): Promise<void>;
}
