INSERT INTO platforms (id, name, website, status)
VALUES
    ('0cf9ca92-b5dd-490f-9de7-52faf9231c23', 'HackerOne', NULL, 'active'),
    ('13549d92-83c0-4e22-95a1-9137893f9f2a', 'Bugcrowd', NULL, 'active'),
    ('3dfaf7f6-cea6-433a-b799-090073824028', 'Intigriti', NULL, 'active'),
    ('d9be5036-1372-4054-a960-87cf2d4b122a', 'YesWeHack', NULL, 'active'),
    ('84c70f68-d230-40e0-85c7-d1b73e12fe07', 'Immunefi', NULL, 'active'),
    ('3319b00d-d946-4996-8654-0009d1084ad2', 'Synack', NULL, 'active'),
    ('2be72d8d-0001-4bcf-a52d-c842a09c7909', 'HackenProof', NULL, 'active'),
    ('5c29450a-76f4-4756-b81b-68834320709f', 'Cantina', NULL, 'active'),
    ('8da55a33-2b78-4897-b9b9-f7d6f43e0aaa', 'Sherlock', NULL, 'active'),
    ('0aa4230a-7d48-4f74-81a6-d5e10f4eafb6', 'Code4rena', NULL, 'active'),
    ('a12f3f18-f19c-4d97-bafc-7c8c863d0f6d', 'Open Bug Bounty', NULL, 'active')
ON CONFLICT (name) DO NOTHING;
