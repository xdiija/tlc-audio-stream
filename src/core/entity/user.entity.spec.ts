import { UserEntity } from '@src/core/entity/user.entity.js';

describe('UserEntity', () => {
  it('AUTH-06 stores the email trimmed, in Unicode NFC and lowercased', () => {
    // "é" as "e" + U+0301 (NFD), with spaces and capitals around it.
    const user = UserEntity.createNew({
      email: '  Jose\u0301.Silva@Example.COM ',
      name: 'José',
      passwordHash: '$scrypt$x',
    });

    expect(user.getEmail()).toBe('jos\u00e9.silva@example.com');
  });

  it('AUTH-06 stores the name trimmed', () => {
    const user = UserEntity.createNew({
      email: 'a@example.com',
      name: '  Ana Souza  ',
      passwordHash: '$scrypt$x',
    });

    expect(user.getName()).toBe('Ana Souza');
  });

  it('AUTH-06 serializes no password hash and starts unverified', () => {
    const user = UserEntity.createNew({
      email: 'a@example.com',
      name: 'Ana',
      passwordHash: '$scrypt$secret',
    });

    expect(user.serialize()).toEqual({
      id: user.getId(),
      email: 'a@example.com',
      name: 'Ana',
      emailVerified: false,
      createdAt: user.getCreatedAt(),
    });
  });
});
