using UnityEngine;

namespace GtaLite
{
    public class DeliveryZone : MonoBehaviour
    {
        private MissionDirector director;

        public void Configure(MissionDirector missionDirector)
        {
            director = missionDirector;
        }

        private void OnTriggerEnter(Collider other)
        {
            if (director == null || !director.CanDeliver)
            {
                return;
            }

            var vehicle = other.GetComponentInParent<VehicleController>();
            if (vehicle != null && vehicle == director.GetawayCar)
            {
                director.CompleteDelivery();
            }
        }
    }
}
