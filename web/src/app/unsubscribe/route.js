import {handleUnsubscribe} from '../../lib/waitlist-unsubscribe.mjs';
export const runtime='nodejs';
export function GET(request){return handleUnsubscribe(request);}
export function POST(request){return handleUnsubscribe(request);}
