import type { Opening } from '../types';
import { acceleratedLondon } from './accelerated-london';
import { bertin } from './bertin';
import { evans } from './evans';
import { halloween } from './halloween';
import { italian } from './italian';
import { ruyLopez } from './ruy-lopez';

export const ALL_OPENINGS: Opening[] = [acceleratedLondon, italian, evans, ruyLopez, halloween, bertin];
