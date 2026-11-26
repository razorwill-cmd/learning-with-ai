-- Recovered from setup/index.html (db-schema.sql in the zip is corrupt)
CREATE TABLE users (
    id VARCHAR(255) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    passwordHash VARCHAR(255) NOT NULL,
    avatar VARCHAR(50) DEFAULT 'avatar01',
    defaultTheme VARCHAR(50) DEFAULT 'system',
    model VARCHAR(100) DEFAULT 'claude-sonnet-5-5',
    isAdmin BOOLEAN DEFAULT FALSE
);

CREATE TABLE learning_plans (
    id VARCHAR(255) PRIMARY KEY,
    ownerId VARCHAR(255) NOT NULL,
    topic TEXT NOT NULL,
    title TEXT NOT NULL,
    chatPersona TEXT,
    modules JSON,
    collaborators JSON,
    isCollaborative BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (ownerId) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE notes (
    id VARCHAR(255) PRIMARY KEY,
    userId VARCHAR(255) NOT NULL,
    title TEXT NOT NULL,
    content LONGTEXT,
    createdAt BIGINT NOT NULL,
    FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE forum_posts (
    id VARCHAR(255) PRIMARY KEY,
    userId VARCHAR(255),
    userName VARCHAR(255) NOT NULL,
    userAvatar VARCHAR(50) NOT NULL,
    title TEXT NOT NULL,
    content LONGTEXT,
    createdAt BIGINT NOT NULL,
    commentCount INT DEFAULT 0,
    upvotes INT DEFAULT 0,
    downvotes INT DEFAULT 0,
    userVotes JSON
);

CREATE TABLE forum_comments (
    id VARCHAR(255) PRIMARY KEY,
    postId VARCHAR(255) NOT NULL,
    userId VARCHAR(255) NOT NULL,
    userName VARCHAR(255) NOT NULL,
    userAvatar VARCHAR(50) NOT NULL,
    content LONGTEXT,
    createdAt BIGINT NOT NULL,
    upvotes INT DEFAULT 0,
    downvotes INT DEFAULT 0,
    userVotes JSON,
    sharedPlanTitle TEXT,
    sharedPlanDescription TEXT,
    sharedPlanTopic TEXT,
    isPlanOfTheWeek BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (postId) REFERENCES forum_posts(id) ON DELETE CASCADE
);

CREATE INDEX idx_plan_of_the_week ON forum_comments(isPlanOfTheWeek);

CREATE TABLE invitations (
    id VARCHAR(255) PRIMARY KEY,
    planId VARCHAR(255) NOT NULL,
    inviterId VARCHAR(255) NOT NULL,
    inviteeEmail VARCHAR(255) NOT NULL,
    status ENUM('pending', 'accepted', 'declined') DEFAULT 'pending',
    createdAt BIGINT NOT NULL,
    FOREIGN KEY (planId) REFERENCES learning_plans(id) ON DELETE CASCADE,
    FOREIGN KEY (inviterId) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_invitee_email (inviteeEmail)
);

CREATE TABLE live_chat_messages (
    id VARCHAR(255) PRIMARY KEY,
    userId VARCHAR(255) NOT NULL,
    userName VARCHAR(255) NOT NULL,
    userAvatar VARCHAR(50) NOT NULL,
    content TEXT NOT NULL,
    createdAt BIGINT NOT NULL,
    FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
);
