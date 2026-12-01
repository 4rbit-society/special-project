export type Role = 'caregiver' | 'ot' | 'sped_teacher';

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface UserWithHash extends PublicUser {
  passwordHash: string;
  staffPinHash: string | null;
}

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
}

/**
 * Data-access boundary for users (§7.3). Password and PIN hashes remain inside
 * authentication code and are never included in public user responses.
 */
export interface UserRepository {
  /** Returns null if the email is already registered. */
  insert(user: NewUser): Promise<PublicUser | null>;
  findByEmailWithHash(email: string): Promise<UserWithHash | null>;
  findById(id: number): Promise<PublicUser | null>;
  updateName(id: number, name: string): Promise<PublicUser | null>;
  getStaffPinHash(id: number): Promise<string | null>;
  setStaffPinHash(id: number, hash: string): Promise<void>;
}

export class InMemoryUserRepository implements UserRepository {
  private users: UserWithHash[] = [];
  private nextId = 1;

  async insert(user: NewUser): Promise<PublicUser | null> {
    if (this.users.some((u) => u.email === user.email)) return null;
    const row: UserWithHash = { id: this.nextId++, ...user, staffPinHash: null };
    this.users.push(row);
    return toPublic(row);
  }

  async findByEmailWithHash(email: string): Promise<UserWithHash | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findById(id: number): Promise<PublicUser | null> {
    const row = this.users.find((u) => u.id === id);
    return row ? toPublic(row) : null;
  }

  async updateName(id: number, name: string): Promise<PublicUser | null> {
    const user = this.users.find((row) => row.id === id);
    if (!user) return null;
    user.name = name;
    return toPublic(user);
  }

  async getStaffPinHash(id: number): Promise<string | null> {
    return this.users.find((user) => user.id === id)?.staffPinHash ?? null;
  }

  async setStaffPinHash(id: number, hash: string): Promise<void> {
    const user = this.users.find((row) => row.id === id);
    if (user) user.staffPinHash = hash;
  }
}

function toPublic({ id, name, email, role }: UserWithHash): PublicUser {
  return { id, name, email, role };
}
