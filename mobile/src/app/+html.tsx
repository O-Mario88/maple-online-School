/**
 * The HTML every web page starts from (Expo Router's web template, from Expo's own starting file).
 * It adds the site's default title and description, so every page, including those still saying
 * "Coming soon", has both before any script runs; a page with its own <Head> title replaces them.
 * headNodes and bodyNodes carry the app's styles and scripts: leaving them out stops the app loading.
 */
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { ReactNode } from 'react';

export default function Root({ children }: { children: ReactNode }) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>Maple Online School</title>
        <meta
          name="description"
          content="Maple Online School: live classes, recorded lessons, a digital library and progress tracking for learners, parents, teachers and schools. Learning Without Borders."
        />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
