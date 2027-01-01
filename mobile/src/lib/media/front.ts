/** Whether the screen something is drawn on is the one in front. Set by InFrontScreen; apart from it, so a pop-up needs no router. */
import { createContext, use } from 'react';

export const InFront = createContext(true);

export const useInFront = () => use(InFront);
