export const IS_MOBILE_DEVICE =
  typeof window !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth <= 1024));
