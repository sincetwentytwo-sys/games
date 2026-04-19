using System.Collections.Generic;
using UnityEngine;

namespace GtaLite
{
    public class CityBuilder : MonoBehaviour
    {
        public void Build()
        {
            BuildGround();
            BuildRoadGrid();
            BuildBlocks();
            BuildProps();
            BuildPerimeterWalls();
        }

        private void BuildGround()
        {
            var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Ground";
            ground.transform.SetParent(transform, false);
            ground.transform.localScale = new Vector3(22f, 1f, 22f);
            ground.GetComponent<Renderer>().sharedMaterial = RuntimeArt.CreateLitMaterial(new Color(0.17f, 0.42f, 0.18f), 0.08f, 0f);
        }

        private void BuildRoadGrid()
        {
            var roadMaterial = RuntimeArt.CreateLitMaterial(new Color(0.13f, 0.13f, 0.15f), 0.28f, 0f);
            var laneMaterial = RuntimeArt.CreateLitMaterial(new Color(0.8f, 0.71f, 0.22f), 0.2f, 0f);

            CreateRoad(new Vector3(0f, 0.03f, 0f), new Vector3(18f, 0.06f, 180f), roadMaterial);
            CreateRoad(new Vector3(0f, 0.04f, 42f), new Vector3(180f, 0.06f, 18f), roadMaterial);
            CreateRoad(new Vector3(0f, 0.04f, -42f), new Vector3(180f, 0.06f, 18f), roadMaterial);
            CreateRoad(new Vector3(-48f, 0.04f, 0f), new Vector3(18f, 0.06f, 180f), roadMaterial);
            CreateRoad(new Vector3(48f, 0.04f, 0f), new Vector3(18f, 0.06f, 180f), roadMaterial);

            for (var z = -80f; z <= 80f; z += 20f)
            {
                CreateRoad(new Vector3(0f, 0.05f, z), new Vector3(1f, 0.04f, 4f), laneMaterial);
            }

            for (var x = -80f; x <= 80f; x += 20f)
            {
                CreateRoad(new Vector3(x, 0.05f, 42f), new Vector3(4f, 0.04f, 1f), laneMaterial);
                CreateRoad(new Vector3(x, 0.05f, -42f), new Vector3(4f, 0.04f, 1f), laneMaterial);
            }
        }

        private void BuildBlocks()
        {
            var palette = new[]
            {
                RuntimeArt.CreateLitMaterial(new Color(0.71f, 0.66f, 0.58f), 0.15f, 0f),
                RuntimeArt.CreateLitMaterial(new Color(0.52f, 0.55f, 0.63f), 0.2f, 0.03f),
                RuntimeArt.CreateLitMaterial(new Color(0.8f, 0.74f, 0.64f), 0.2f, 0f),
                RuntimeArt.CreateLitMaterial(new Color(0.59f, 0.7f, 0.79f), 0.24f, 0.05f)
            };

            var random = new System.Random(19);
            var blocks = new List<Vector2>
            {
                new Vector2(-74f, -74f),
                new Vector2(-74f, 10f),
                new Vector2(-18f, -74f),
                new Vector2(-18f, 10f),
                new Vector2(38f, -74f),
                new Vector2(38f, 10f)
            };

            foreach (var block in blocks)
            {
                for (var row = 0; row < 3; row++)
                {
                    for (var col = 0; col < 2; col++)
                    {
                        var width = 12f + (float)random.NextDouble() * 8f;
                        var depth = 12f + (float)random.NextDouble() * 8f;
                        var height = 8f + (float)random.NextDouble() * 26f;
                        var x = block.x + col * 22f + (float)random.NextDouble() * 2f;
                        var z = block.y + row * 28f + (float)random.NextDouble() * 2f;

                        var building = GameObject.CreatePrimitive(PrimitiveType.Cube);
                        building.name = "Building";
                        building.transform.SetParent(transform, false);
                        building.transform.position = new Vector3(x, height * 0.5f, z);
                        building.transform.localScale = new Vector3(width, height, depth);
                        building.GetComponent<Renderer>().sharedMaterial = palette[random.Next(palette.Length)];
                    }
                }
            }
        }

        private void BuildProps()
        {
            var crateMaterial = RuntimeArt.CreateLitMaterial(new Color(0.55f, 0.38f, 0.2f), 0.12f, 0f);
            for (var i = 0; i < 12; i++)
            {
                var crate = GameObject.CreatePrimitive(PrimitiveType.Cube);
                crate.name = "Crate";
                crate.transform.SetParent(transform, false);
                crate.transform.position = new Vector3(-20f + i * 4f, 0.65f, 18f + (i % 3) * 4f);
                crate.transform.localScale = new Vector3(1.6f, 1.3f, 1.6f);
                crate.GetComponent<Renderer>().sharedMaterial = crateMaterial;
            }

            var parkMaterial = RuntimeArt.CreateLitMaterial(new Color(0.21f, 0.5f, 0.25f), 0.1f, 0f);
            var park = GameObject.CreatePrimitive(PrimitiveType.Cube);
            park.name = "Park";
            park.transform.SetParent(transform, false);
            park.transform.position = new Vector3(58f, 0.5f, -50f);
            park.transform.localScale = new Vector3(32f, 1f, 24f);
            park.GetComponent<Renderer>().sharedMaterial = parkMaterial;
        }

        private void BuildPerimeterWalls()
        {
            var wallMaterial = RuntimeArt.CreateLitMaterial(new Color(0.38f, 0.42f, 0.47f), 0.2f, 0.02f);
            var walls = new[]
            {
                new Vector3(0f, 3f, 109f),
                new Vector3(0f, 3f, -109f),
                new Vector3(109f, 3f, 0f),
                new Vector3(-109f, 3f, 0f)
            };

            foreach (var wallPosition in walls)
            {
                var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
                wall.name = "BoundaryWall";
                wall.transform.SetParent(transform, false);
                wall.transform.position = wallPosition;
                wall.transform.localScale = wallPosition.x == 0f ? new Vector3(220f, 6f, 2f) : new Vector3(2f, 6f, 220f);
                wall.GetComponent<Renderer>().sharedMaterial = wallMaterial;
            }
        }

        private void CreateRoad(Vector3 position, Vector3 scale, Material material)
        {
            var road = GameObject.CreatePrimitive(PrimitiveType.Cube);
            road.name = "Road";
            road.transform.SetParent(transform, false);
            road.transform.position = position;
            road.transform.localScale = scale;
            road.GetComponent<Renderer>().sharedMaterial = material;
        }
    }
}
