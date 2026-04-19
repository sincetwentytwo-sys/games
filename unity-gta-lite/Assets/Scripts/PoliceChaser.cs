using UnityEngine;

namespace GtaLite
{
    [RequireComponent(typeof(Rigidbody))]
    public class PoliceChaser : MonoBehaviour
    {
        [SerializeField] private float acceleration = 24f;
        [SerializeField] private float steering = 110f;
        [SerializeField] private float topSpeed = 24f;
        [SerializeField] private float sideGrip = 12f;

        private Rigidbody body;
        private Transform target;
        private bool chaseEnabled;
        private Vector3 spawnPosition;
        private Quaternion spawnRotation;

        public void Configure(Rigidbody rigidbody, Vector3 startPosition, Quaternion startRotation)
        {
            body = rigidbody;
            spawnPosition = startPosition;
            spawnRotation = startRotation;
        }

        private void FixedUpdate()
        {
            if (!chaseEnabled || target == null)
            {
                body.AddForce(-body.velocity * 1.5f, ForceMode.Acceleration);
                return;
            }

            var toTarget = target.position - transform.position;
            toTarget.y = 0f;

            if (toTarget.sqrMagnitude < 0.01f)
            {
                return;
            }

            var localTarget = transform.InverseTransformPoint(target.position);
            var steerInput = Mathf.Clamp(localTarget.x / Mathf.Max(localTarget.magnitude, 1f), -1f, 1f);
            var throttle = localTarget.z >= -2f ? 1f : -0.5f;

            body.AddForce(transform.forward * throttle * acceleration, ForceMode.Acceleration);
            body.MoveRotation(body.rotation * Quaternion.Euler(0f, steerInput * steering * Time.fixedDeltaTime, 0f));

            var lateral = Vector3.Dot(body.velocity, transform.right);
            body.AddForce(-transform.right * lateral * sideGrip, ForceMode.Acceleration);

            var planarVelocity = Vector3.ProjectOnPlane(body.velocity, Vector3.up);
            if (planarVelocity.magnitude > topSpeed)
            {
                var limited = planarVelocity.normalized * topSpeed;
                body.velocity = new Vector3(limited.x, body.velocity.y, limited.z);
            }
        }

        public void SetTarget(Transform chaseTarget)
        {
            target = chaseTarget;
        }

        public void SetChaseEnabled(bool enabled)
        {
            chaseEnabled = enabled;
            if (!enabled)
            {
                target = null;
            }
        }

        public void ResetAgent()
        {
            transform.SetPositionAndRotation(spawnPosition, spawnRotation);
            body.velocity = Vector3.zero;
            body.angularVelocity = Vector3.zero;
            chaseEnabled = false;
            target = null;
        }
    }
}
