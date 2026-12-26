module.exports = {
  rootDir: 'src',
  testRegex: '.*\.spec\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: {
    '^.+\.ts$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json' }],
  },
  moduleNameMapper: {
    '^@(config|modules|shared)/(.*)$': '<rootDir>/$1/$2',
  },
  testEnvironment: 'node',
};
