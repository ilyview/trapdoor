import type { Opening } from '../types';
import { acceleratedLondon } from './accelerated-london';
import { albin } from './albin';
import { alien } from './alien';
import { bertin } from './bertin';
import { caroKann } from './caro-kann';
import { evans } from './evans';
import { halloween } from './halloween';
import { italian } from './italian';
import { kingsIndian } from './kings-indian';
import { latvian } from './latvian';
import { najdorf } from './najdorf';
import { ruyLopez } from './ruy-lopez';

export const ALL_OPENINGS: Opening[] = [
  acceleratedLondon,
  italian,
  evans,
  ruyLopez,
  halloween,
  alien,
  bertin,
  latvian,
  caroKann,
  najdorf,
  albin,
  kingsIndian,
];
