import { SITE } from '../../src/site.config.ts';
import { defineSite } from './standards/site.ts';

export default defineSite({
  name: 'Xtraplaytion',
  dir: 'dist',
  base: SITE.basePath,
});
