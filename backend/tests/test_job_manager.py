"""
Integration tests for the JobManager class.

Tests job lifecycle (creation → status transitions → listing → cleanup)
and thread safety of the job manager.
"""
import pathlib
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from threading import Thread

BACKEND_ROOT = pathlib.Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from utils.job_manager import JobManager, GenerationJob, JobStatus


class JobManagerLifecycleTests(unittest.TestCase):
    """Tests for the full job lifecycle."""

    def setUp(self):
        self.manager = JobManager()

    def _make_job(self, job_id="job-1", job_type="image", status=JobStatus.PENDING):
        return GenerationJob(
            id=job_id,
            type=job_type,
            status=status,
            params={"prompt": "test"},
            output_dir=f"/tmp/outputs/{job_id}",
        )

    def test_add_and_get_job(self):
        job = self._make_job()
        self.manager.add_job(job)

        retrieved = self.manager.get_job("job-1")
        self.assertIsNotNone(retrieved)
        self.assertEqual(retrieved.id, "job-1")
        self.assertEqual(retrieved.status, JobStatus.PENDING)

    def test_get_nonexistent_job_returns_none(self):
        self.assertIsNone(self.manager.get_job("nonexistent"))

    def test_update_job_status_transition(self):
        job = self._make_job()
        self.manager.add_job(job)

        # pending → processing
        self.manager.update_job("job-1", status=JobStatus.PROCESSING, progress=25.0)
        updated = self.manager.get_job("job-1")
        self.assertEqual(updated.status, JobStatus.PROCESSING)
        self.assertEqual(updated.progress, 25.0)

        # processing → completed
        self.manager.update_job(
            "job-1",
            status=JobStatus.COMPLETED,
            progress=100.0,
            result={"images": ["/outputs/job-1/image_001.png"], "seed": 42},
            completed_at=datetime.now(),
        )
        completed = self.manager.get_job("job-1")
        self.assertEqual(completed.status, JobStatus.COMPLETED)
        self.assertEqual(completed.progress, 100.0)
        self.assertIn("images", completed.result)
        self.assertIsNotNone(completed.completed_at)

    def test_update_job_failure_path(self):
        job = self._make_job()
        self.manager.add_job(job)

        self.manager.update_job(
            "job-1",
            status=JobStatus.FAILED,
            error="Out of VRAM",
            completed_at=datetime.now(),
        )

        failed = self.manager.get_job("job-1")
        self.assertEqual(failed.status, JobStatus.FAILED)
        self.assertEqual(failed.error, "Out of VRAM")

    def test_update_job_cancellation(self):
        job = self._make_job(status=JobStatus.PROCESSING)
        self.manager.add_job(job)

        self.manager.update_job(
            "job-1",
            status=JobStatus.CANCELLED,
            completed_at=datetime.now(),
        )

        cancelled = self.manager.get_job("job-1")
        self.assertEqual(cancelled.status, JobStatus.CANCELLED)

    def test_update_nonexistent_job_is_noop(self):
        # Should not raise
        self.manager.update_job("nonexistent", status=JobStatus.COMPLETED)


class JobManagerListingTests(unittest.TestCase):
    """Tests for job listing and filtering."""

    def setUp(self):
        self.manager = JobManager()
        # Create a mix of jobs
        for i, status in enumerate(
            [JobStatus.PENDING, JobStatus.PROCESSING, JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.COMPLETED]
        ):
            job = GenerationJob(
                id=f"job-{i}",
                type="image",
                status=status,
                params={"prompt": f"test {i}"},
                output_dir=f"/tmp/outputs/job-{i}",
            )
            self.manager.add_job(job)

    def test_list_all_jobs(self):
        jobs = self.manager.list_jobs()
        self.assertEqual(len(jobs), 5)

    def test_list_jobs_by_status(self):
        completed = self.manager.list_jobs(status="completed")
        self.assertEqual(len(completed), 2)
        for job in completed:
            self.assertEqual(job.status, JobStatus.COMPLETED)

    def test_list_jobs_with_limit(self):
        jobs = self.manager.list_jobs(limit=3)
        self.assertEqual(len(jobs), 3)

    def test_list_jobs_sorted_newest_first(self):
        jobs = self.manager.list_jobs()
        for i in range(len(jobs) - 1):
            self.assertGreaterEqual(jobs[i].created_at, jobs[i + 1].created_at)


class JobManagerRetentionTests(unittest.TestCase):
    """add_job prunes finished jobs older than the retention window."""

    def _job(self, job_id, status):
        return GenerationJob(
            id=job_id,
            type="image",
            status=status,
            params={},
            output_dir=f"/tmp/outputs/{job_id}",
        )

    def test_adding_a_job_drops_finished_jobs_older_than_a_day(self):
        manager = JobManager()
        ages = {"old-completed": (JobStatus.COMPLETED, 25),
                "old-cancelled": (JobStatus.CANCELLED, 30),
                "old-processing": (JobStatus.PROCESSING, 25),
                "recent-failed": (JobStatus.FAILED, 1)}
        jobs = {job_id: self._job(job_id, status) for job_id, (status, _) in ages.items()}
        for job in jobs.values():
            manager.add_job(job)
        # A day passes for the older ones.
        for job_id, (_, hours) in ages.items():
            jobs[job_id].created_at = datetime.now() - timedelta(hours=hours)

        manager.add_job(self._job("new", JobStatus.PENDING))

        self.assertIsNone(manager.get_job("old-completed"))
        self.assertIsNone(manager.get_job("old-cancelled"))
        self.assertIsNotNone(manager.get_job("old-processing"))
        self.assertIsNotNone(manager.get_job("recent-failed"))
        self.assertIsNotNone(manager.get_job("new"))


class JobManagerSerializationTests(unittest.TestCase):
    """Tests for the job to_dict serialization contract."""

    def test_to_dict_contract(self):
        job = GenerationJob(
            id="job-1",
            type="image",
            status=JobStatus.COMPLETED,
            params={"prompt": "sunset", "width": 1024},
            output_dir="/tmp/outputs/job-1",
            progress=100.0,
            result={"images": ["/outputs/job-1/image_001.png"], "seed": 42},
            completed_at=datetime.now(),
        )

        d = job.to_dict()

        # Verify all required contract fields
        self.assertEqual(d["id"], "job-1")
        self.assertEqual(d["type"], "image")
        self.assertEqual(d["status"], "completed")  # enum .value
        self.assertEqual(d["progress"], 100.0)
        self.assertIsInstance(d["created_at"], str)
        self.assertIsInstance(d["completed_at"], str)
        self.assertEqual(d["result"]["images"], ["/outputs/job-1/image_001.png"])
        self.assertEqual(d["params"]["prompt"], "sunset")
        self.assertIsNone(d["error"])

    def test_to_dict_with_no_result(self):
        job = GenerationJob(
            id="job-2",
            type="video",
            status=JobStatus.PENDING,
            params={},
            output_dir="/tmp/outputs/job-2",
        )

        d = job.to_dict()
        self.assertEqual(d["status"], "pending")
        self.assertIsNone(d["result"])
        self.assertIsNone(d["completed_at"])


class JobManagerPersistenceEncodingTests(unittest.TestCase):
    """B10: params are encoded once per params object, not on every tick."""

    class RecordingStore:
        def __init__(self):
            self.rows = []

        def save(self, row):
            self.rows.append(row)

    def test_progress_updates_reuse_the_encoded_params(self):
        import json
        from unittest import mock

        from utils import job_manager as job_manager_module

        store = self.RecordingStore()
        manager = JobManager()
        manager._store = store
        job = GenerationJob(id="job-1", type="image", status=JobStatus.PENDING,
                            params={"prompt": "sunset", "mask": list(range(100))},
                            output_dir="/tmp/outputs/job-1")
        with mock.patch.object(job_manager_module, "encode_params",
                               wraps=job_manager_module.encode_params) as encode:
            manager.add_job(job)
            for step in range(20):
                manager.update_job("job-1", progress=float(step))
            self.assertEqual(encode.call_count, 1)

            manager.update_job("job-1", params={"prompt": "dawn"})
            self.assertEqual(encode.call_count, 2)

        self.assertEqual(json.loads(store.rows[0]["params"])["prompt"], "sunset")
        self.assertEqual(json.loads(store.rows[-1]["params"]), {"prompt": "dawn"})
        self.assertEqual(len(store.rows), 22)


class JobManagerConcurrencyTests(unittest.TestCase):
    """Basic thread-safety smoke tests."""

    def test_concurrent_add_and_list(self):
        manager = JobManager()

        def add_jobs(start):
            for i in range(50):
                manager.add_job(
                    GenerationJob(
                        id=f"job-{start + i}",
                        type="image",
                        status=JobStatus.PENDING,
                        params={},
                        output_dir=f"/tmp/outputs/job-{start + i}",
                    )
                )

        t1 = Thread(target=add_jobs, args=(0,))
        t2 = Thread(target=add_jobs, args=(100,))
        t1.start()
        t2.start()
        t1.join()
        t2.join()

        jobs = manager.list_jobs(limit=200)
        self.assertEqual(len(jobs), 100)


if __name__ == "__main__":
    unittest.main()
