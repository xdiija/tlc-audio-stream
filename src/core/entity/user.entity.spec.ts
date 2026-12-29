import { UserEntity } from '@src/core/entity/user.entity.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';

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

  const valid = { email: 'a@example.com', name: 'Ana', passwordHash: 'h' };

  it.each([
    ['not a string', 42],
    ['missing', undefined],
    ['without @', 'ana.example.com'],
    ['without a domain dot', 'ana@example'],
    ['with a space inside', 'ana maria@example.com'],
    ['blank', '   '],
    ['255 characters', `${'a'.repeat(243)}@example.com`],
  ])('AUTH-02 refuses an email %s', (_case, email) => {
    expect(() => UserEntity.createNew({ ...valid, email })).toThrow(
      InvalidAccountException,
    );
  });

  it('AUTH-02 accepts an email of exactly 254 characters', () => {
    const email = `${'a'.repeat(242)}@example.com`;
    expect(email).toHaveLength(254);
    expect(UserEntity.createNew({ ...valid, email }).getEmail()).toBe(email);
  });

  it.each([
    ['7 characters', '1234567'],
    ['129 characters', 'a'.repeat(129)],
    ['not a string', 12345678],
    ['missing', undefined],
  ])('AUTH-03 refuses a password of %s', (_case, password) => {
    expect(() => UserEntity.checkPassword(password)).toThrow(
      InvalidAccountException,
    );
  });

  it.each([
    ['8 characters', '12345678'],
    ['128 characters', 'a'.repeat(128)],
  ])('AUTH-03 accepts a password of %s', (_case, password) => {
    expect(UserEntity.checkPassword(password)).toBe(password);
  });

  it.each([
    ['blank after trim', '   '],
    ['101 characters', 'a'.repeat(101)],
    ['not a string', 7],
    ['missing', undefined],
  ])('AUTH-04 refuses a name %s', (_case, name) => {
    expect(() => UserEntity.createNew({ ...valid, name })).toThrow(
      InvalidAccountException,
    );
  });

  it.each([
    ['1 character', 'A'],
    ['100 characters after trim', `  ${'a'.repeat(100)}  `],
  ])('AUTH-04 accepts a name of %s', (_case, name) => {
    expect(UserEntity.createNew({ ...valid, name }).getName()).toBe(
      name.trim(),
    );
  });
});
