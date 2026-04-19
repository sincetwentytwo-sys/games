using UnityEngine;

namespace GtaLite
{
    [RequireComponent(typeof(Rigidbody))]
    [RequireComponent(typeof(CapsuleCollider))]
    public class PlayerCharacter : MonoBehaviour
    {
        [SerializeField] private float walkSpeed = 8f;
        [SerializeField] private float sprintSpeed = 12f;
        [SerializeField] private float acceleration = 22f;
        [SerializeField] private float jumpForce = 7.5f;
        [SerializeField] private float interactRange = 3.2f;

        private Rigidbody body;
        private CapsuleCollider capsule;
        private Renderer[] cachedRenderers;
        private bool jumpQueued;
        private bool controlsEnabled = true;
        private Vector3 spawnPosition;

        public VehicleController CurrentVehicle { get; private set; }

        public Transform ViewTarget
        {
            get
            {
                if (CurrentVehicle != null)
                {
                    return CurrentVehicle.CameraAnchor;
                }

                return transform;
            }
        }

        public bool IsDriving => CurrentVehicle != null;

        public void Configure(Vector3 startPosition)
        {
            spawnPosition = startPosition;
        }

        private void Awake()
        {
            body = GetComponent<Rigidbody>();
            capsule = GetComponent<CapsuleCollider>();
            cachedRenderers = GetComponentsInChildren<Renderer>();
        }

        private void Update()
        {
            if (Input.GetKeyDown(KeyCode.Tab))
            {
                var locked = Cursor.lockState == CursorLockMode.Locked;
                Cursor.lockState = locked ? CursorLockMode.None : CursorLockMode.Locked;
                Cursor.visible = locked;
            }

            if (CurrentVehicle != null || !controlsEnabled)
            {
                return;
            }

            if (Input.GetKeyDown(KeyCode.E))
            {
                TryEnterVehicle();
            }

            if (Input.GetButtonDown("Jump"))
            {
                jumpQueued = true;
            }
        }

        private void FixedUpdate()
        {
            if (CurrentVehicle != null || !controlsEnabled)
            {
                return;
            }

            var input = new Vector3(Input.GetAxisRaw("Horizontal"), 0f, Input.GetAxisRaw("Vertical"));
            var cameraTransform = Camera.main != null ? Camera.main.transform : transform;
            var forward = Vector3.ProjectOnPlane(cameraTransform.forward, Vector3.up).normalized;
            var right = Vector3.ProjectOnPlane(cameraTransform.right, Vector3.up).normalized;

            var desiredDirection = (forward * input.z + right * input.x).normalized;
            var targetSpeed = Input.GetKey(KeyCode.LeftShift) ? sprintSpeed : walkSpeed;
            var currentHorizontal = new Vector3(body.velocity.x, 0f, body.velocity.z);
            var desiredVelocity = desiredDirection * targetSpeed;
            var nextHorizontal = Vector3.MoveTowards(currentHorizontal, desiredVelocity, acceleration * Time.fixedDeltaTime);

            body.velocity = new Vector3(nextHorizontal.x, body.velocity.y, nextHorizontal.z);

            if (desiredDirection.sqrMagnitude > 0.001f)
            {
                var facing = Quaternion.LookRotation(desiredDirection, Vector3.up);
                body.MoveRotation(Quaternion.Slerp(body.rotation, facing, 12f * Time.fixedDeltaTime));
            }

            if (jumpQueued && IsGrounded())
            {
                body.AddForce(Vector3.up * jumpForce, ForceMode.VelocityChange);
            }

            jumpQueued = false;
        }

        public void SetControlsEnabled(bool enabled)
        {
            controlsEnabled = enabled;
            if (!enabled)
            {
                body.velocity = new Vector3(0f, body.velocity.y, 0f);
            }
        }

        public void EnterVehicle(VehicleController vehicle)
        {
            CurrentVehicle = vehicle;
            body.velocity = Vector3.zero;
            body.angularVelocity = Vector3.zero;
            body.isKinematic = true;
            capsule.enabled = false;

            foreach (var currentRenderer in cachedRenderers)
            {
                currentRenderer.enabled = false;
            }

            transform.SetParent(vehicle.SeatPoint, false);
            transform.localPosition = Vector3.zero;
            transform.localRotation = Quaternion.identity;
        }

        public void ExitVehicle(Vector3 worldPosition, Quaternion worldRotation)
        {
            transform.SetParent(null, true);
            transform.SetPositionAndRotation(worldPosition, worldRotation);

            body.isKinematic = false;
            capsule.enabled = true;
            CurrentVehicle = null;

            foreach (var currentRenderer in cachedRenderers)
            {
                currentRenderer.enabled = true;
            }
        }

        public void ResetToSpawn()
        {
            ForceOnFoot(spawnPosition, Quaternion.identity);
        }

        public void ForceOnFoot(Vector3 worldPosition, Quaternion worldRotation)
        {
            CurrentVehicle = null;
            transform.SetParent(null, true);
            transform.SetPositionAndRotation(worldPosition, worldRotation);
            body.isKinematic = false;
            capsule.enabled = true;
            body.velocity = Vector3.zero;
            body.angularVelocity = Vector3.zero;

            foreach (var currentRenderer in cachedRenderers)
            {
                currentRenderer.enabled = true;
            }
        }

        private bool IsGrounded()
        {
            return Physics.SphereCast(transform.position + Vector3.up * 0.15f, 0.28f, Vector3.down, out _, 0.8f, ~0, QueryTriggerInteraction.Ignore);
        }

        private void TryEnterVehicle()
        {
            VehicleController bestVehicle = null;
            var bestDistance = interactRange;

            foreach (var vehicle in VehicleController.Instances)
            {
                if (!vehicle.CanEnter(this, interactRange))
                {
                    continue;
                }

                var distance = Vector3.Distance(transform.position, vehicle.SeatPoint.position);
                if (distance < bestDistance)
                {
                    bestDistance = distance;
                    bestVehicle = vehicle;
                }
            }

            if (bestVehicle != null)
            {
                bestVehicle.Enter(this);
            }
        }
    }
}
