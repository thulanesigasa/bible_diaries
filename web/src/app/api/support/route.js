import {handleSupport} from '../../../lib/support.mjs';
export const runtime='nodejs';
export async function POST(request) {return handleSupport(request);}
