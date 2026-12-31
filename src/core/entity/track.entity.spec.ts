import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { TrackEntity } from '@src/core/entity/track.entity.js';
import { InvalidTrackException } from '@src/core/exception/invalid-track.exception.js';

describe('TrackEntity.createNew', () => {
  const audio = AudioEntity.createNew({
    url: 'audio/a.mp3',
    sizeInKb: 408,
    duration: 26,
  });
  const create = (title: unknown, artist: unknown) =>
    TrackEntity.createNew({
      ownerId: '00000000-0000-4000-8000-000000000001',
      title,
      artist,
      audio,
    });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['empty', ''],
    ['only spaces', '   '],
  ])('TRK-06 rejects a %s title', (_name, title) => {
    expect(() => create(title, 'Nobody')).toThrow(
      new InvalidTrackException('title and artist are required.'),
    );
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['only spaces', ' \t '],
  ])('TRK-06 rejects a %s artist', (_name, artist) => {
    expect(() => create('Silence', artist)).toThrow(
      new InvalidTrackException('title and artist are required.'),
    );
  });

  it('TRK-06 keeps the title and artist trimmed', () => {
    const track = create('  Silence ', ' Nobody  ');

    expect(track.getTitle()).toBe('Silence');
    expect(track.getArtist()).toBe('Nobody');
  });

  const tooLong =
    'title and artist must be single strings of at most 200 characters.';

  it.each([
    ['an array (field sent twice)', ['a', 'b']],
    ['a number', 42],
    ['an object', { a: 1 }],
  ])('TRK-16 rejects a title that is %s', (_name, title) => {
    expect(() => create(title, 'Nobody')).toThrow(
      new InvalidTrackException(tooLong),
    );
  });

  it('TRK-16 rejects an artist that is an array', () => {
    expect(() => create('Silence', ['a', 'b'])).toThrow(
      new InvalidTrackException(tooLong),
    );
  });

  it('TRK-16 rejects a title or artist longer than 200 characters after trim', () => {
    expect(() => create('a'.repeat(201), 'Nobody')).toThrow(
      new InvalidTrackException(tooLong),
    );
    expect(() => create('Silence', 'b'.repeat(201))).toThrow(
      new InvalidTrackException(tooLong),
    );
  });

  it('TRK-16 accepts exactly 200 characters, counted after trim', () => {
    const track = create(`  ${'a'.repeat(200)}  `, 'b'.repeat(200));

    expect(track.getTitle()).toHaveLength(200);
    expect(track.getArtist()).toHaveLength(200);
  });
});

describe('TrackEntity.downloadFileName', () => {
  const named = (artist: string, title: string) =>
    TrackEntity.createNew({
      ownerId: '00000000-0000-4000-8000-000000000001',
      title,
      artist,
      audio: AudioEntity.createNew({
        url: 'audio/a.mp3',
        sizeInKb: 408,
        duration: 26,
      }),
    }).downloadFileName();

  it('LINK-05 names the file "<artist> - <title>.mp3"', () => {
    expect(named('Nobody', 'Silence')).toBe('Nobody - Silence.mp3');
  });

  it('LINK-05 replaces / \\ : * ? " < > | with _', () => {
    expect(named('AC/DC', 'Back: In')).toBe('AC_DC - Back_ In.mp3');
    expect(named('a\\b*c?d', '"e"<f>g|h')).toBe('a_b_c_d - _e__f_g_h.mp3');
  });

  it('LINK-05 replaces control characters with _', () => {
    expect(named('Tab\there', 'New\nline\u0000\u007f')).toBe(
      'Tab_here - New_line__.mp3',
    );
  });

  it('LINK-05 keeps accents and every other character', () => {
    expect(named('Caetano Veloso', 'Coração Vagabundo (ao vivo) & mais!')).toBe(
      'Caetano Veloso - Coração Vagabundo (ao vivo) & mais!.mp3',
    );
  });
});

describe('TrackEntity.createImport', () => {
  const OWNER = '00000000-0000-4000-8000-000000000001';
  const VIDEO = 'jNQXAC9IVRw';

  it('IMP-12 gives an omitted title and artist their provisional values', () => {
    const track = TrackEntity.createImport({ ownerId: OWNER, videoId: VIDEO });

    expect(track.getTitle()).toBe('YouTube jNQXAC9IVRw');
    expect(track.getArtist()).toBe('YouTube');
    expect(track.getStatus()).toBe('importing');
    expect(track.getFailureReason()).toBeNull();
    expect(track.isReady()).toBe(false);
  });

  it('IMP-03 keeps a title and artist the user sent, trimmed as an upload’s', () => {
    const track = TrackEntity.createImport({
      ownerId: OWNER,
      videoId: VIDEO,
      title: '  Zoo  ',
      artist: ' Jawed ',
    });

    expect(track.getTitle()).toBe('Zoo');
    expect(track.getArtist()).toBe('Jawed');
  });

  it.each([
    ['blank', '   ', 'title and artist are required.'],
    ['null', null, 'title and artist are required.'],
    [
      'over 200 characters',
      'a'.repeat(201),
      'title and artist must be single strings of at most 200 characters.',
    ],
    [
      'not a string',
      ['a', 'b'],
      'title and artist must be single strings of at most 200 characters.',
    ],
  ])('IMP-03 rejects a %s title the user sent', (_name, title, message) => {
    expect(() =>
      TrackEntity.createImport({ ownerId: OWNER, videoId: VIDEO, title }),
    ).toThrow(new InvalidTrackException(message));
  });
});

describe('TrackEntity.videoText', () => {
  it('IMP-04 trims the video’s text', () => {
    expect(TrackEntity.videoText('  Me at the zoo \n')).toBe('Me at the zoo');
  });

  it('IMP-04 cuts the video’s text to 200 characters', () => {
    expect(TrackEntity.videoText('x'.repeat(250))).toBe('x'.repeat(200));
  });

  it('IMP-04 never keeps half of a character cut at 200', () => {
    const text = TrackEntity.videoText(`${'x'.repeat(199)}😀tail`);

    expect(text).toBe('x'.repeat(199));
  });

  it.each([
    ['blank', '   '],
    ['empty', ''],
    ['missing', undefined],
    ['not a string', 42],
  ])(
    'IMP-04 gives nothing for a %s value, so the provisional one stays',
    (_name, value) => {
      expect(TrackEntity.videoText(value)).toBeUndefined();
    },
  );
});
