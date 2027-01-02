/**
 * Drawing a file's front for its card, for code that runs in a browser: the web app (FrontMaker.web.tsx) and the phone
 * apps' web view (FrontDom.tsx). A PDF gives its first page, a video a still from its first second, and a picture itself
 * made small. Nothing of the file is kept here.
 */
import { Maple } from '@/constants/maple';
import { openBook } from '@/features/learner/reader/pdf-canvas';

/** Wide enough for the largest card on a sharp screen. */
const FRONT_WIDTH = 480;
/** A still is taken here: a film's very first frame is often black. */
const STILL_AT_SECONDS = 1;
const LONGEST_WAIT_MS = 25_000;
const QUALITY = 0.82;

/** Waits for work that may never answer, such as a video the browser can't play. */
function inTime<T>(work: Promise<T>): Promise<T> {
  return Promise.race([work, new Promise<T>((_, no) => setTimeout(() => no(new Error('took too long')), LONGEST_WAIT_MS))]);
}

function paper(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = FRONT_WIDTH;
  canvas.height = Math.max(1, Math.round((FRONT_WIDTH * height) / width));
  const ink = canvas.getContext('2d');
  if (!ink || !(width > 0)) throw new Error('nothing to draw');
  // A picture with see-through parts is saved on white, not black.
  ink.fillStyle = Maple.white;
  ink.fillRect(0, 0, canvas.width, canvas.height);
  return [canvas, ink];
}

async function firstPage(uri: string): Promise<HTMLCanvasElement> {
  const doc = await openBook(uri);
  try {
    const page = await doc.getPage(1);
    const size = page.getViewport({ scale: 1 });
    const [canvas] = paper(size.width, size.height);
    await page.render({ canvas, viewport: page.getViewport({ scale: FRONT_WIDTH / size.width }) }).promise;
    return canvas;
  } finally {
    void doc.loadingTask.destroy();
  }
}

async function still(uri: string): Promise<HTMLCanvasElement> {
  const film = document.createElement('video');
  film.crossOrigin = 'anonymous';
  film.muted = true;
  film.playsInline = true;
  film.src = uri;
  try {
    await new Promise<void>((yes, no) => {
      film.onerror = () => no(new Error('this browser can’t play it'));
      film.onended = () => yes();
      film.ontimeupdate = () => film.currentTime >= STILL_AT_SECONDS && yes();
      film.play().catch(no);
    });
    const [canvas, ink] = paper(film.videoWidth, film.videoHeight);
    ink.drawImage(film, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    film.pause();
    film.removeAttribute('src');
    film.load();
  }
}

async function small(uri: string): Promise<HTMLCanvasElement> {
  const picture = document.createElement('img');
  picture.crossOrigin = 'anonymous';
  picture.src = uri;
  await picture.decode();
  const [canvas, ink] = paper(picture.naturalWidth, picture.naturalHeight);
  ink.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The front as a JPEG in a data address, which is how a web view can hand it to the app around it. */
export async function drawFront(uri: string, mime: string): Promise<string> {
  const draw = mime === 'application/pdf' ? firstPage : mime.startsWith('video/') ? still : small;
  return (await inTime(draw(uri))).toDataURL('image/jpeg', QUALITY);
}
