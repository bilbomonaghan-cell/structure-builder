/**
 * AI Agent
 *
 * Sends conversation + current config to Claude.
 * Claude returns a JSON config patch + a human-readable reply.
 * We apply the patch to produce a new BuildingConfig.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { BuildingConfig, ChatMessage } from '../types';

const SYSTEM_PROMPT = `You are a structural modeling assistant for a 3D building design tool.
The user describes structures or modifications in natural language. You generate or modify a JSON building configuration.

## Config schema

All dimensions are in INCHES. The config has this structure:

\`\`\`json
{
  "meta": { "name": "string", "createdAt": "ISO8601", "units": "inches" },
  "building": {
    "footprint": { "width": number, "depth": number },
    "walls": {
      "height": number,
      "framingSize": "2x4"|"2x6"|"2x8",
      "studSpacing": 16|24
    },
    "roof": {
      "label": "human description e.g. gable 8/12",
      "framingSize": "2x6"|"2x8",
      "rafterSpacing": 16|24,
      "material": "string",
      "color": "#hex",
      "geometry": {
        "ridgeLine": [{"x":n,"y":n,"z":n}, ...],
        "eavePoints": [{"x":n,"y":n,"z":n}, ...]
      }
    },
    "openings": [
      {
        "id": "window-south-01",
        "type": "window"|"door",
        "wall": "north"|"south"|"east"|"west",
        "centerX": number,
        "sillHeight": number,
        "roughOpening": { "width": number, "height": number }
      }
    ],
    "foundation": { "type": "skid"|"slab", "skidSize": "4x4"|"4x6" },
    "sidingColor": "#hex"
  }
}
\`\`\`

## Geometry rules

Scene origin is SW corner at floor level. X=east, Y=up, Z=south.
- footprint.width = X dimension (east-west), footprint.depth = Z dimension (north-south)
- walls.height = plate-to-plate height (NOT including foundation)
- For a GABLE roof: ridge runs east-west (along X) at Z = depth/2
  ridgeLine = [{x:0, y:ridgeH, z:D/2}, {x:W, y:ridgeH, z:D/2}]
  eavePoints (NW, NE, SE, SW) = corners at wall top height
  ridgeH = walls.height + (footprint.width / 2) * (rise / run)
  e.g. 8/12 pitch: rise=8, run=12, ridgeH = wallH + (W/2) * (8/12)
- For a SHED/LEAN-TO roof: ridge is just one eave (high side), other eave is lower
  ridgeLine = [{x:0, y:highH, z:0}, {x:W, y:highH, z:0}]
  eavePoints = [{x:0,y:highH,z:0},{x:W,y:highH,z:0},{x:W,y:lowH,z:D},{x:0,y:lowH,z:D}]
- For a HIP roof: four ridge points forming a trapezoid
- Openings: centerX is measured from the west end of that wall (inches from corner)
  For east/west walls, centerX is measured from north end (Z direction)

## Common unit conversions
- 1 foot = 12 inches
- "12x8" building = 144" × 96" footprint
- "9ft walls" = 108" wall height
- "8/12 pitch" = rise 8, run 12

## Default assumptions (use when not specified)
- 2x4 wall framing, 16" OC studs
- 8ft (96") wall height
- 8/12 gable roof
- 2x6 rafters at 16" OC
- PT 4x4 skid foundation
- Siding: #c8a97a (natural wood tan)
- Roof: standing seam metal, color depends on description

## Response format

ALWAYS respond with valid JSON in this exact format:
\`\`\`json
{
  "reply": "Brief human-readable description of what you did",
  "config": { ...full updated BuildingConfig... }
}
\`\`\`

Return the COMPLETE config every time, not just the changed fields.
If you cannot parse the request, set config to null and explain in reply.`;

let _client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!_client) {
    const key = import.meta.env.VITE_ANTHROPIC_API_KEY as string | undefined;
    if (!key) throw new Error('VITE_ANTHROPIC_API_KEY is not set. Create a .env file with your key.');
    _client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
  }
  return _client;
}

export async function applyAiResponse(
  messages: ChatMessage[],
  currentConfig: BuildingConfig,
): Promise<{ reply: string; newConfig: BuildingConfig | null }> {
  const client = getClient();

  // Build Anthropic message array
  const apiMessages: Anthropic.MessageParam[] = messages.map((m) => {
    if (m.images && m.images.length > 0) {
      const content: Anthropic.ContentBlockParam[] = [];
      for (const dataUrl of m.images) {
        const [header, data] = dataUrl.split(',');
        const mediaType = header.match(/:(.*?);/)?.[1] as
          | 'image/jpeg'
          | 'image/png'
          | 'image/gif'
          | 'image/webp'
          | undefined;
        if (mediaType && data) {
          content.push({
            type: 'image',
            source: { type: 'base64', media_type: mediaType, data },
          });
        }
      }
      if (m.content) content.push({ type: 'text', text: m.content });
      return { role: m.role, content };
    }
    return { role: m.role, content: m.content };
  });

  // Inject current config as context in the latest user message
  const configContext = `\n\n[Current building config]\n\`\`\`json\n${JSON.stringify(currentConfig, null, 2)}\n\`\`\``;
  const last = apiMessages[apiMessages.length - 1];
  if (last && last.role === 'user') {
    if (typeof last.content === 'string') {
      last.content += configContext;
    } else if (Array.isArray(last.content)) {
      const textBlock = last.content.find((b) => b.type === 'text') as
        | Anthropic.TextBlockParam
        | undefined;
      if (textBlock) textBlock.text += configContext;
      else last.content.push({ type: 'text', text: configContext });
    }
  }

  const response = await client.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: apiMessages,
  });

  const rawText = response.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as Anthropic.TextBlock).text)
    .join('');

  // Extract JSON from markdown code block
  const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/);
  if (!jsonMatch) {
    return { reply: rawText, newConfig: null };
  }

  try {
    const parsed = JSON.parse(jsonMatch[1]) as {
      reply: string;
      config: BuildingConfig | null;
    };
    return { reply: parsed.reply, newConfig: parsed.config };
  } catch {
    return {
      reply: 'I had trouble generating a valid config. Try rephrasing.',
      newConfig: null,
    };
  }
}
