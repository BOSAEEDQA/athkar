import React from 'react';

const regular = require('../assets/Cairo-Regular.ttf');
const bold = require('../assets/Cairo-Bold.ttf');
const faces = `@font-face{font-family:Cairo;src:url(${JSON.stringify(regular)});font-display:swap}
@font-face{font-family:CairoBold;src:url(${JSON.stringify(bold)});font-display:swap}`;

// Let the browser render Arabic fallback text immediately. CSS handles cached,
// slow and failed fonts without promises, loading timeouts or React remounts.
export default function Typography({ children }) {
  return <><style>{faces}</style>{children(null)}</>;
}
