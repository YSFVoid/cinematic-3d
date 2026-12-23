# /// script
# requires-python = ">=3.12"
# dependencies = ["mcp==1.30.0"]
# ///
"""Run a real MCP client against a throwaway project or check a selected project film."""
import asyncio
from pathlib import Path
import subprocess
import sys
import tempfile
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def exercise(project, video, real):
    script = Path(__file__).with_name('cinematic_mcp.py').resolve()
    config = StdioServerParameters(command='uv', args=['run', '--script', str(script), '--root', str(project)])
    async with stdio_client(config) as (reader, writer), ClientSession(reader, writer) as client:
        await client.initialize()
        tools = (await client.list_tools()).tools
        assert {t.name for t in tools} == {'cinematic_status','cinematic_probe','cinematic_frames','cinematic_check'}
        assert all(t.annotations.readOnlyHint for t in tools)
        async def call(tool, bad=False, **args):
            res = await client.call_tool('cinematic_'+tool, args)
            assert bool(res.isError) == bad, (tool, res.content[0].type, getattr(res.content[0], 'text', '')[:400])
            return res
        status = (await call('status')).structuredContent
        assert status['on_path']['ffmpeg'] and status['on_path']['ffprobe']
        probe = (await call('probe',video=video)).structuredContent
        print(status, probe, flush=True)
        preview = await call('frames',video=video,indices=[1,0,1])
        assert len(preview.content)==3 and all(p.type=='image' for p in preview.content)
        assert preview.content[0].data==preview.content[2].data
        for path in ('../outside.mp4', str(project/video), 'input.txt', 'https://example.com/a.mov', 'missing.mp4'):
            await call('probe',True,video=path)
        for frames in ([],[-1],[0]*9,[999999]):
            await call('frames',True,video=video,indices=frames)
        await call('check',True,video=video,cuts=[5,3])
        if real:
            summary = (await call('check', video=video, expect=sys.argv[2], cuts=list(map(int,sys.argv[3].split(','))),
                                  require_audio=True, bt709=True)).structuredContent
            assert summary['passed'],summary
        else:
            summary = (await call('check',video=video,expect='160x90@24x24')).structuredContent
            assert summary['passed'] and summary['frames']==24,summary
            bad = (await call('check',video=video,expect='160x90@24x25',require_audio=True)).structuredContent
            assert not bad['passed'] and len(bad['failed'])==2, bad
        print(summary)
        print('Passed discovery, media probes, JPEG frames, invalid inputs and delivery checks.')


if __name__=='__main__':
    if len(sys.argv)==4:
        asyncio.run(exercise(Path.cwd(),sys.argv[1],True))
    elif len(sys.argv)==1:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=160x90:r=24:d=1',
                            '-c:v','libx264',str(path/'test film.mp4')],check=True)
            asyncio.run(exercise(path,'test film.mp4',False))
    else:
        raise SystemExit('Use no arguments, or VIDEO WIDTHxHEIGHT@FPSxCOUNT CUTS')
