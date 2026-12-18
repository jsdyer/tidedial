"""Exercise the exact generated controller without importing a hardware library."""
import contextlib
import datetime
import io
import json
import pathlib
import subprocess
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]


class Motor:
    def __init__(self):
        self.targets=[]
        self.stopped=False

    def run_to_position(self,target,speed):
        self.targets.append((target,speed))

    def stop(self):
        self.stopped=True


class MotorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        expression="""
        import fs from 'node:fs';
        import {program} from './web/model.mjs';
        const p=JSON.parse(fs.readFileSync('web/plans/2026-12-14.json')).find(x=>x.code==='07735');
        console.log(program(fs.readFileSync('web/controller.txt','utf8'),p));
        """
        text=subprocess.check_output(['node','--input-type=module','-e',expression],cwd=ROOT,text=True)
        cls.scope={'__name__':'mock'}
        exec(compile(text,'dial.py','exec'),cls.scope)
        cls.plan=cls.scope['PLAN']
        cls.start=cls.plan['start']
        cls.end=cls.start+60*sum(cls.plan['minutes'])

    def test_exclusive_end(self):
        position=self.scope['position']
        self.assertIsNone(position(self.start-1))
        self.assertIsNone(position(self.end))
        self.assertIsNotNone(position(self.end-1))
        self.assertEqual(position(self.start),0)
        target=datetime.datetime.fromisoformat('2026-12-18T10:00:00+00:00')
        self.assertAlmostEqual(position(target.timestamp()),180*87/273)

    def test_drive_reverse_stop_and_expiry(self):
        for reverse in (False,True):
            motor=Motor()
            calls=[0]
            t=[self.start+self.plan['minutes'][0]*30]
            def wait(n):
                self.assertTrue(0<n<=30)
                t[0]=self.end
                calls[0]+=1
                self.assertLess(calls[0],3)
            output=io.StringIO()
            with contextlib.redirect_stdout(output):
                self.scope['drive'](motor,reverse,lambda:t[0],wait)
            self.assertEqual(motor.targets,[(-90 if reverse else 90,10)])
            self.assertTrue(motor.stopped)
            self.assertIn("STALE",output.getvalue())

    def test_no_motion_before_or_after_and_stop_if_interrupted(self):
        with contextlib.redirect_stdout(io.StringIO()):
            for t in (self.start-3600,self.end+60):
                motor=Motor()
                self.scope['drive'](motor,clock=lambda:t)
                self.assertTrue(motor.stopped)
                self.assertFalse(motor.targets)
            def interrupt(_):
                raise KeyboardInterrupt
            motor=Motor()
            with self.assertRaises(KeyboardInterrupt):
                self.scope['drive'](motor,clock=lambda:self.start,wait=interrupt)
            self.assertTrue(motor.stopped)


if __name__=='__main__':
    unittest.main()
