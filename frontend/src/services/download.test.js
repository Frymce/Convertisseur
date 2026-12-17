import { parseContentDisposition, formatSize } from './download';

test.each([
  ['attachment; filename="photo.png"', 'photo.png'],
  ['attachment; filename="été photo.png"', 'été photo.png'],
  ["attachment; filename=\"?? ?.png\"; filename*=UTF-8''%E6%97%A5%E6%9C%AC%20%F0%9F%90%B1.png", '日本 🐱.png'],
  ['attachment; filename=simple.jpg', 'simple.jpg'],
  ['attachment; filename="a \\"b\\".gif"', 'a "b".gif'],
  ['attachment', null],
  [undefined, null],
])('parseContentDisposition(%s)', (header, expected) => {
  expect(parseContentDisposition(header)).toBe(expected);
});

test('formatSize', () => {
  expect(formatSize(100)).toBe('1 KB');
  expect(formatSize(20 * 1024)).toBe('20 KB');
  expect(formatSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
});
