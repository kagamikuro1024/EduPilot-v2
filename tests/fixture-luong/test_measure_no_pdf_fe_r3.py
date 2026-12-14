from copy import deepcopy
import importlib.util
from pathlib import Path
import tempfile
import unittest

import no_pdf_r3_gate as gate

spec=importlib.util.spec_from_file_location('measure',Path(__file__).with_name('measure-no-pdf-fe-r3.py'))
measure=importlib.util.module_from_spec(spec)
spec.loader.exec_module(measure)


class MeasurementTest(unittest.TestCase):
    def test_buildx_release_only(self):
        good=('v0.39.1','0.39.1','github.com/docker/buildx v0.39.1 4ab886ccb')
        for value in good:
            self.assertEqual(measure.release(value),'0.39.1')
        self.assertNotEqual(measure.release('v0.39.10'),'0.39.1')
        for value in ('v0.39.1-rc1','v0.39.1-dirty','v0.39.1 deadbee-dirty','v0.39.1\nnew','something v0.39.1'):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError,'buildx_release'):
                measure.release(value)

    def test_receipt_requires_complete_new_stage_and_same_mount_layout(self):
        initial=(23_622_332_416,400_000)
        limits=(12*gate.GIB+12288,250_000)
        fresh=(11*gate.GIB,170_000)
        paths=dict.fromkeys(gate.SOURCES,(7,4096,'ext4'))
        engine=dict(version='28.0.4',buildx='0.39.1',builder='docker',storage='overlay2')
        rows=[(1,'tick','-',[initial])]+[(i*20_000_000,edge,slug,[fresh]) for i,(edge,slug) in enumerate(
              ((edge,slug) for slug in gate.STEPS for edge in ('before','after')),1)]+[(1_000_000_000,'tick','-',[fresh])]
        def verify(base=initial,end=fresh,layout=paths,result=engine,samples=rows,rc=0,began=0,now=2_000_000_000):
            return gate.stage_receipt(base,samples,end,limits,layout,engine,result,rc,'ext4',began,now)
        good=verify()
        self.assertEqual((good['status'],good['stage'],good['phases'],good['fs']),('sampled_only','untar-target',17,'ext4'))
        for changes in ({'base':(initial[0]-1,400_000)}, {'end':(10*gate.GIB,150_000)},
                        {'end':(11*gate.GIB,149_999)}, {'end':(10*gate.GIB+1,150_000)},
                        {'layout':dict(paths,workspace=(8,4096,'ext4'))}, {'layout':dict(paths,tmp=(7,1024,'ext4'))},
                        {'layout':dict(paths,docker=(7,4096,'xfs'))}, {'result':dict(engine,version='28.0.5')},
                        {'result':dict(engine,buildx='0.39.10')}, {'samples':rows[:9]+rows[10:]},
                        {'samples':rows[:-1]+[(3_000_000_000,'tick','-',[fresh])]},
                        {'rc':1}, {'began':-2_000_000_000}, {'now':3_000_000_001}):
            with self.subTest(changes=list(changes)), self.assertRaises(ValueError):
                verify(**changes)
        touch=deepcopy(rows)
        touch[1]=(touch[1][0],'before','verify-contexts',[(10*gate.GIB,170_001)])
        with self.assertRaises(ValueError):
            verify(samples=touch)

    def test_artifact_remains_during_final_receipt(self):
        with tempfile.TemporaryDirectory() as temp:
            scratch=Path(temp)
            files={'pair.json':3,**{f'{side}/{part}':2 for side in ('target','rollback')
                                  for part in ('app.tar','tree.json','provenance.json')}}
            for name,size in files.items():
                path=scratch/'bundle'/name
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_bytes(b'0'*size)
            archive=scratch/'artifact.zip'
            archive.write_bytes(b'mock')
            self.assertEqual(measure.received(scratch,dict(bundleFileBytes=files,zipBytes=4)),scratch/'bundle/target')
            archive.unlink()
            with self.assertRaisesRegex(ValueError,'bundle_bytes'):
                measure.received(scratch,dict(bundleFileBytes=files,zipBytes=4))


if __name__=='__main__':
    unittest.main()
