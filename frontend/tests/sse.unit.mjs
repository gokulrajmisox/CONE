import test from "node:test";
import assert from "node:assert/strict";
import {StreamDecoder,newer} from "../lib/sse.ts";
test("decodes fragmented named SSE and keepalives",()=>{const decoder=new StreamDecoder();assert.deepEqual(decoder.push(": ping\r\n\r\nid: 9\r\nevent: tool.blocked"),[]);
assert.deepEqual(decoder.push('\r\ndata: {"safe":true}\r\n\r\n'),[{id:"9",type:"tool.blocked",data:{safe:true}}]);});
test("ignores malformed data and compares cursors without precision loss",()=>{const decoder=new StreamDecoder();assert.deepEqual(decoder.push("data: bad\n\n"),[]);assert.equal(newer("9007199254740992","9007199254740993"),true);assert.equal(newer("8","8"),false);});
