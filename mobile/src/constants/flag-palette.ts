// Its own file, so only the pages that draw a flag download it (npm run check:bundle).
/** The colours of the national flags Maple draws. */
export const FlagPalette = {
  // Uganda's flag, drawn beside the country in School Connect's exam registration.
  flagUgBlack: '#000000',
  flagUgYellow: '#FCDC04',
  flagUgRed: '#D90000',
  // Kenya's and Tanzania's, for the International Exam Centre Directory.
  flagKeBlack: '#000000',
  flagKeRed: '#BB0000',
  flagKeGreen: '#006600',
  flagTzGreen: '#1EB53A',
  flagTzYellow: '#FCD116',
  flagTzBlack: '#000000',
  flagTzBlue: '#00A3DD',
  flagNgGreen: '#008753',
  flagRwBlue: '#00A1DE',
  flagRwYellow: '#FAD201',
  flagRwGreen: '#20603D',
  flagGhRed: '#CE1126',
  flagGhYellow: '#FCD116',
  flagGhGreen: '#006B3F',
  flagGhBlack: '#000000',
  flagZaRed: '#E03C31',
  flagZaBlue: '#001489',
  flagZaGreen: '#007749',
  flagZaYellow: '#FFB81C',
  flagZaBlack: '#000000',
  flagGbBlue: '#012169',
  flagGbRed: '#C8102E',
} as const;
