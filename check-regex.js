const fs = require('fs');
const path = 'D:\\Projects\\Flutter_Projects\\RyuBreedAdmin_Worker\\admin-dashboard\\client\\components\\InstituteDataSection.jsx';
const c = fs.readFileSync(path, 'utf8');
const lines = c.split('\n');
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  let inString = null;
  for (let j = 0; j < line.length; j++) {
    const ch = line[j];
    if (ch === '"' || ch === "'") {
      if (!inString) inString = ch;
      else if (inString === ch) inString = null;
      continue;
    }
    if (!inString && ch === '/') {
      // Check if this is a regex delimiter (not // or /*)
      // A / after start of line or after whitespace/binary ops could be regex
      console.log(`Line ${i+1}, char ${j}: '/' found, context: ${line.substring(Math.max(0, j-5), j+5)}`);
    }
  }
}