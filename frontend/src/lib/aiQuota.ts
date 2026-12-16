import { secureRandomString } from '@/lib/utils';
import { browserId } from './quotaState';

export const getVisitorId = browserId('sn_visitor_id', () =>
  'v_' + Date.now().toString(36) + '_' + secureRandomString(16));
