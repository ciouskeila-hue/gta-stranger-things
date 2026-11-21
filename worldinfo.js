// Print the Worlds.xml record for one world, so the map-file names it asks for
// are visible next to the grid slot they occupy.
//
//   node worldinfo.js <Worlds.xml> <WorldName>
const fs = require('fs');
const [, , inp, want] = process.argv;
const xml = fs.readFileSync(inp, 'utf8');
const re = /<World\b[^>]*>[\s\S]*?<\/World>/g;
let m;
while ((m = re.exec(xml))) {
  const block = m[0];
  const nm = (block.match(/<World[^>]*\bName="([^"]*)"/) || [])[1];
  if (nm === want || (want === '*' && /WorldMap/.test(nm))) console.log(block.trim(), '\n');
}
