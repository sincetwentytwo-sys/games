using UnityEngine;

namespace GtaLite
{
    public class MissionDirector : MonoBehaviour
    {
        public enum MissionStage
        {
            ReachVehicle,
            DeliverVehicle,
            Success,
            Busted
        }

        private PlayerCharacter player;
        private DeliveryZone deliveryZone;
        private PoliceChaser[] policeUnits;
        private Vector3 playerSpawn;

        public VehicleController GetawayCar { get; private set; }
        public MissionStage Stage { get; private set; }
        public float Heat { get; private set; }
        public string ObjectiveText { get; private set; }

        public bool CanDeliver => Stage == MissionStage.DeliverVehicle;

        public void Initialize(PlayerCharacter playerCharacter, VehicleController getawayCar, DeliveryZone zone, PoliceChaser[] police)
        {
            player = playerCharacter;
            GetawayCar = getawayCar;
            deliveryZone = zone;
            policeUnits = police;
            playerSpawn = player.transform.position;

            deliveryZone.Configure(this);
            ResetMission();
        }

        private void Update()
        {
            if (Stage == MissionStage.ReachVehicle && GetawayCar.IsOccupiedByPlayer)
            {
                Stage = MissionStage.DeliverVehicle;
                ObjectiveText = "Lose the cops and deliver the car to the green drop zone.";
                deliveryZone.gameObject.SetActive(true);
                foreach (var police in policeUnits)
                {
                    police.SetChaseEnabled(true);
                }
            }

            if (Stage == MissionStage.DeliverVehicle)
            {
                var chaseTarget = GetawayCar.IsOccupiedByPlayer ? GetawayCar.transform : player.transform;
                foreach (var police in policeUnits)
                {
                    police.SetTarget(chaseTarget);
                }

                UpdateHeat(chaseTarget);
            }

            if ((Stage == MissionStage.Success || Stage == MissionStage.Busted) && Input.GetKeyDown(KeyCode.R))
            {
                ResetMission();
            }
        }

        public void CompleteDelivery()
        {
            if (Stage != MissionStage.DeliverVehicle)
            {
                return;
            }

            Stage = MissionStage.Success;
            ObjectiveText = "Delivery complete. Press R to run the mission again.";
            deliveryZone.gameObject.SetActive(false);
            foreach (var police in policeUnits)
            {
                police.SetChaseEnabled(false);
            }

            player.SetControlsEnabled(true);
            GetawayCar.SetControlEnabled(true);
        }

        public void ResetMission()
        {
            Stage = MissionStage.ReachVehicle;
            Heat = 0f;
            ObjectiveText = "Find the orange car, press E to steal it, then drive it to the green zone.";
            deliveryZone.gameObject.SetActive(false);

            GetawayCar.ResetVehicle();
            player.SetControlsEnabled(true);
            player.ForceOnFoot(playerSpawn, Quaternion.identity);
            GetawayCar.SetControlEnabled(true);

            foreach (var police in policeUnits)
            {
                police.ResetAgent();
            }
        }

        private void UpdateHeat(Transform chaseTarget)
        {
            var nearestDistance = float.MaxValue;
            foreach (var police in policeUnits)
            {
                nearestDistance = Mathf.Min(nearestDistance, Vector3.Distance(police.transform.position, chaseTarget.position));
            }

            if (nearestDistance < 14f)
            {
                Heat += (14f - nearestDistance) * 7.5f * Time.deltaTime;
            }
            else
            {
                Heat -= 18f * Time.deltaTime;
            }

            Heat = Mathf.Clamp(Heat, 0f, 100f);

            if (Heat >= 100f)
            {
                Stage = MissionStage.Busted;
                ObjectiveText = "Busted. Press R to reset and try the heist again.";
                deliveryZone.gameObject.SetActive(false);
                player.SetControlsEnabled(false);
                GetawayCar.SetControlEnabled(false);

                foreach (var police in policeUnits)
                {
                    police.SetChaseEnabled(false);
                }
            }
        }
    }
}
